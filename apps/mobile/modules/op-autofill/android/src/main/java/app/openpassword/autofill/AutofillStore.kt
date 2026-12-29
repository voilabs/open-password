package app.openpassword.autofill

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.annotation.RequiresApi
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.math.BigInteger
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Autofill çekirdeği (Android). Biçim ve kriptografi src/lib/autofill/format.ts ile birebir:
 *   shared = ECDH(Keystore özel anahtarı, epk).x
 *   key    = HKDF-SHA256(shared, salt = epk‖pub, info = "open-password/autofill/v1", 32)
 *   ct     = AES-256-GCM(key, iv, aad = "<vaultId>/<entryId>")
 *
 * Özel anahtar Android Keystore'da (donanım destekli), dışa aktarılamaz; kullanımı son
 * [AUTH_WINDOW_SEC] saniye içinde güçlü biyometri veya ekran kilidi doğrulaması ister; hangisinin
 * sunulacağını [AutofillAuthActivity] tercihe göre seçer (API 31+).
 */
object AutofillStore {
  const val KEY_ALIAS = "op_autofill_v1"
  const val AUTH_WINDOW_SEC = 15
  private val INFO = "open-password/autofill/v1".toByteArray()

  val supported: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

  fun dir(ctx: Context) = File(ctx.noBackupFilesDir, "autofill").apply { mkdirs() }

  private fun safe(id: String) = id.filter { it.isLetterOrDigit() || it == '-' || it == '_' }

  // ---------------------------------------------------------------- Anahtar

  private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private const val PREFS = "op_autofill"
  private const val PREF_LOCK_FALLBACK = "lockFallback"

  /** "Biyometri yoksa ekran kilidi" — uygulama ayarından (op-bio-lock-fallback) yansıtılır. */
  fun setLockFallback(ctx: Context, on: Boolean) =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(PREF_LOCK_FALLBACK, on).apply()

  fun lockFallback(ctx: Context): Boolean =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_LOCK_FALLBACK, false)

  private const val PREF_USED = "used"

  /** JSON: entry id → time of the last fill on this device (epoch ms). No names or sites. */
  fun usage(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(PREF_USED, null) ?: "{}"

  fun markUsed(ctx: Context, id: String) {
    val all = runCatching { JSONObject(usage(ctx)) }.getOrDefault(JSONObject()).put(id, System.currentTimeMillis())
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(PREF_USED, all.toString()).commit()
  }

  fun hasKey(): Boolean = supported && keyStore().containsAlias(KEY_ALIAS)

  /** Yoksa üretir; açık anahtarı sıkıştırılmamış nokta (65 bayt) olarak döndürür. */
  @RequiresApi(Build.VERSION_CODES.S)
  fun ensureKey(): ByteArray {
    val ks = keyStore()
    // Eski geliştirme sürümü anahtarı yalnızca biyometriye bağlıydı: ekran kilidini kabul etmiyorsa yeniden üret
    if (ks.containsAlias(KEY_ALIAS) && !acceptsDeviceCredential(ks)) ks.deleteEntry(KEY_ALIAS)
    if (!ks.containsAlias(KEY_ALIAS)) {
      val spec = KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_AGREE_KEY)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setUserAuthenticationRequired(true)
        // Anahtar güçlü biyometriyi VE ekran kilidini kabul eder; hangisinin isteneceğine istem karar verir
        // (tercih kapalıyken istem yalnızca biyometri sunar). Böylece tercih değişince anahtar yeniden üretilmez.
        .setUserAuthenticationParameters(AUTH_WINDOW_SEC, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
        .setInvalidatedByBiometricEnrollment(false)
        .build()
      KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").apply { initialize(spec) }.generateKeyPair()
    }
    return uncompressed(ks.getCertificate(KEY_ALIAS).publicKey as ECPublicKey)
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun acceptsDeviceCredential(ks: KeyStore): Boolean = runCatching {
    val key = ks.getKey(KEY_ALIAS, null) as PrivateKey
    val info = KeyFactory.getInstance(key.algorithm, "AndroidKeyStore").getKeySpec(key, android.security.keystore.KeyInfo::class.java)
    (info.userAuthenticationType and KeyProperties.AUTH_DEVICE_CREDENTIAL) != 0
  }.getOrDefault(true)

  fun deleteKey() {
    if (supported) runCatching { keyStore().deleteEntry(KEY_ALIAS) }
  }

  private fun pad32(b: BigInteger): ByteArray {
    val raw = b.toByteArray().let { if (it.size > 32) it.copyOfRange(it.size - 32, it.size) else it }
    return ByteArray(32 - raw.size) + raw
  }

  private fun uncompressed(k: ECPublicKey) = byteArrayOf(4) + pad32(k.w.affineX) + pad32(k.w.affineY)

  // ---------------------------------------------------------------- Dosyalar

  fun writeVault(ctx: Context, vaultId: String, json: String) {
    val f = File(dir(ctx), "vault-${safe(vaultId)}.json")
    val tmp = File(f.path + ".tmp")
    tmp.writeText(json)
    tmp.renameTo(f)
  }

  fun removeVault(ctx: Context, vaultId: String) {
    File(dir(ctx), "vault-${safe(vaultId)}.json").delete()
  }

  fun reset(ctx: Context) {
    dir(ctx).deleteRecursively()
    deleteKey()
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(PREF_USED).apply()
    ctx.getSharedPreferences(LINKS_PREFS, Context.MODE_PRIVATE).edit().clear().apply()
  }

  data class Item(
    val vaultId: String, val vaultName: String, val epk: String, val id: String, val title: String, val user: String,
    val hosts: List<String>, val domains: List<String>, val packages: List<String>, val iv: String, val ct: String,
  )

  fun loadAll(ctx: Context): List<Item> {
    val out = mutableListOf<Item>()
    val files = dir(ctx).listFiles { f -> f.name.startsWith("vault-") && f.name.endsWith(".json") } ?: return out
    for (f in files) {
      val s = runCatching { JSONObject(f.readText()) }.getOrNull() ?: continue
      if (s.optInt("v") != 1) continue
      val items = s.optJSONArray("items") ?: continue
      for (i in 0 until items.length()) {
        val it = items.getJSONObject(i)
        out += Item(
          s.getString("vaultId"), s.optString("vaultName"), s.getString("epk"), it.getString("id"), it.optString("title"),
          it.optString("user"), strings(it.optJSONArray("hosts")), strings(it.optJSONArray("domains")),
          strings(it.optJSONArray("packages")), it.getString("iv"), it.getString("ct"),
        )
      }
    }
    return out
  }

  private fun strings(a: JSONArray?): List<String> = if (a == null) emptyList() else List(a.length()) { a.getString(it) }

  fun find(ctx: Context, vaultId: String, id: String) = loadAll(ctx).firstOrNull { it.vaultId == vaultId && it.id == id }

  // ---------------------------------------------------------------- Çözme

  data class Secret(val username: String, val email: String, val password: String)

  /** Kimlik doğrulamadan sonraki [AUTH_WINDOW_SEC] saniye içinde çağrılmalı. */
  @RequiresApi(Build.VERSION_CODES.S)
  fun decrypt(item: Item): Secret {
    val ks = keyStore()
    val priv = ks.getKey(KEY_ALIAS, null) as PrivateKey
    val pub = ks.getCertificate(KEY_ALIAS).publicKey as ECPublicKey
    val epkBytes = b64(item.epk)
    val epk = KeyFactory.getInstance("EC").generatePublic(
      ECPublicKeySpec(ECPoint(BigInteger(1, epkBytes.copyOfRange(1, 33)), BigInteger(1, epkBytes.copyOfRange(33, 65))), pub.params),
    )
    val ka = KeyAgreement.getInstance("ECDH", "AndroidKeyStore")
    ka.init(priv)
    ka.doPhase(epk, true)
    val shared = ka.generateSecret()
    val key = hkdf(shared, epkBytes + uncompressed(pub), INFO, 32)
    shared.fill(0)
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, b64(item.iv)))
    c.updateAAD("${item.vaultId}/${item.id}".toByteArray())
    val pt = c.doFinal(b64(item.ct))
    key.fill(0)
    val j = JSONObject(String(pt, Charsets.UTF_8))
    pt.fill(0)
    return Secret(j.optString("username"), j.optString("email"), j.optString("password"))
  }

  private fun b64(s: String) = android.util.Base64.decode(s, android.util.Base64.DEFAULT)

  /** RFC 5869 HKDF-SHA256 (CryptoKit hkdfDerivedSymmetricKey ve @noble/hashes ile aynı). */
  fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray, len: Int): ByteArray {
    val prk = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(salt, "HmacSHA256")) }.doFinal(ikm)
    val out = java.io.ByteArrayOutputStream()
    var t = ByteArray(0)
    var i = 1
    while (out.size() < len) {
      val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(prk, "HmacSHA256")) }
      t = mac.doFinal(t + info + byteArrayOf(i.toByte()))
      out.write(t)
      i++
    }
    return out.toByteArray().copyOf(len)
  }

  // ---------------------------------------------------------------- Eşleştirme (src/core/url.ts)

  private fun isIp(h: String) = h.contains(':') || Regex("""^\d{1,3}(\.\d{1,3}){3}$""").matches(h)

  /** Public Suffix List: an exception rule wins, otherwise the longest rule, otherwise the last label. */
  fun publicSuffix(host: String): String {
    val p = host.split('.')
    for (i in 0 until p.size - 1) {
      if ("!" + p.drop(i).joinToString(".") in PSL_RULES) return p.drop(i + 1).joinToString(".")
    }
    for (i in p.indices) {
      val candidate = p.drop(i).joinToString(".")
      if (candidate in PSL_RULES) return candidate
      if (i + 1 < p.size && "*." + p.drop(i + 1).joinToString(".") in PSL_RULES) return candidate
    }
    return p.last()
  }

  fun registrable(host: String): String {
    if (isIp(host) || host == "localhost") return host
    val suffix = publicSuffix(host)
    if (suffix == host) return host
    val rest = host.substring(0, host.length - suffix.length - 1)
    return rest.substringAfterLast('.') + "." + suffix
  }

  /** 2 = tam ana bilgisayar, 1 = aynı alan adı, 0 = yok. */
  fun quality(item: Item, host: String): Int = when {
    host in item.hosts -> 2
    registrable(host) in item.domains -> 1
    else -> 0
  }

  // ---------------------------------------------------------------- Android uygulaması → alan adı

  private const val LINKS_PREFS = "op_autofill_links"

  /**
   * Paket adından aday alan adı (com.example.android → example.com), sitenin kendi
   * /.well-known/assetlinks.json dosyasıyla (Digital Asset Links) doğrulanır: paket adı ve
   * uygulamanın imza sertifikası SHA-256 parmak izi eşleşmeli. Üçüncü taraf API'ye istek yok.
   * Sonuç önbelleğe alınır. Ağ çağrısı — ana iş parçacığında çağırma.
   */
  fun verifiedDomainFor(ctx: Context, pkg: String): String? {
    val prefs = ctx.getSharedPreferences(LINKS_PREFS, Context.MODE_PRIVATE)
    prefs.getString(pkg, null)?.let { return it.ifEmpty { null } }
    val candidate = candidateDomain(pkg) ?: return null
    val fp = signingFingerprint(ctx, pkg) ?: return null
    val ok = runCatching {
      val conn = URL("https://$candidate/.well-known/assetlinks.json").openConnection() as HttpURLConnection
      conn.connectTimeout = 2000
      conn.readTimeout = 2000
      conn.instanceFollowRedirects = false
      if (conn.responseCode != 200) return@runCatching false
      val arr = JSONArray(conn.inputStream.bufferedReader().use { it.readText().take(200_000) })
      (0 until arr.length()).any { i ->
        val t = arr.getJSONObject(i).optJSONObject("target") ?: return@any false
        t.optString("namespace") == "android_app" && t.optString("package_name") == pkg &&
          strings(t.optJSONArray("sha256_cert_fingerprints")).any { it.equals(fp, ignoreCase = true) }
      }
    }.getOrDefault(false)
    prefs.edit().putString(pkg, if (ok) candidate else "").apply()
    return if (ok) candidate else null
  }

  private val TLDS = setOf("com", "org", "net", "io", "app", "dev", "co", "me", "tr", "de", "uk", "fr", "nl", "es", "it")

  fun candidateDomain(pkg: String): String? {
    val p = pkg.lowercase().split('.')
    if (p.size < 2 || p[0] !in TLDS) return null
    return "${p[1]}.${p[0]}"
  }

  private fun signingFingerprint(ctx: Context, pkg: String): String? = runCatching {
    val info = ctx.packageManager.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES)
    val sig = info.signingInfo?.apkContentsSigners?.firstOrNull() ?: return null
    MessageDigest.getInstance("SHA-256").digest(sig.toByteArray()).joinToString(":") { "%02X".format(it) }
  }.getOrNull()
}
