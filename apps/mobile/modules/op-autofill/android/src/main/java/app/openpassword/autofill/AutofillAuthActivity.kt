package app.openpassword.autofill

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.service.autofill.Dataset
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.widget.RemoteViews
import android.security.keystore.UserNotAuthenticatedException
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Seçilen öneri için kimlik doğrulaması ister (varsayılan: yalnızca güçlü biyometri; tercihle ekran kilidi); başarılıysa yalnızca o kaydı
 * Keystore anahtarıyla çözer ve değerleri içeren Dataset'i autofill çerçevesine döndürür.
 */
class AutofillAuthActivity : FragmentActivity() {
  companion object {
    const val EXTRA_VAULT = "op.vault"
    const val EXTRA_ITEM = "op.item"
    const val EXTRA_USER_IDS = "op.userIds"
    const val EXTRA_PASS_IDS = "op.passIds"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return finishWith(null)
    val vault = intent.getStringExtra(EXTRA_VAULT)
    val itemId = intent.getStringExtra(EXTRA_ITEM)
    val item = if (vault != null && itemId != null) AutofillStore.find(this, vault, itemId) else null
    if (item == null) return finishWith(null)

    ask(item, if (AutofillStore.lockFallback(this)) BIOMETRIC_WEAK or DEVICE_CREDENTIAL else BIOMETRIC_STRONG)
  }

  /**
   * Tercih kapalı: yalnızca güçlü biyometri, iptal düğmesi "Ana parolayı kullan" (uygulamayı açar).
   * Tercih açık ("biyometri yoksa ekran kilidi"): zayıf biyometri veya PIN / desen / şifre.
   * Keystore anahtarı güçlü biyometri veya ekran kilidiyle açılır; zayıf biyometri (ör. kamera ile yüz tanıma)
   * istemi geçse de anahtarı AÇMAZ → bu durumda bir kez yalnızca ekran kilidiyle tekrar sorulur.
   */
  private fun ask(item: AutofillStore.Item, authenticators: Int) {
    val strongOnly = authenticators == BIOMETRIC_STRONG
    val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        val secret = try {
          AutofillStore.decrypt(item)
        } catch (e: UserNotAuthenticatedException) {
          if (authenticators != DEVICE_CREDENTIAL) return ask(item, DEVICE_CREDENTIAL)
          null
        } catch (e: Exception) {
          null
        }
        if (secret == null) return finishWith(null)
        AutofillStore.markUsed(this@AutofillAuthActivity, item.id)
        finishWith(dataset(item, secret))
      }
      override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
        // "Ana parolayı kullan" (negatif düğme) veya biyometri kilitlendi: servis ana parolayı ASLA istemez;
        // uygulamayı açarız, kullanıcı orada ana parolayla açar.
        if (errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON || errorCode == BiometricPrompt.ERROR_LOCKOUT ||
          errorCode == BiometricPrompt.ERROR_LOCKOUT_PERMANENT || errorCode == BiometricPrompt.ERROR_NO_BIOMETRICS) {
          packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
        finishWith(null)
      }
    })
    val info = BiometricPrompt.PromptInfo.Builder()
      .setTitle("Open Password")
      .setSubtitle(listOf(item.title, item.user).filter { it.isNotEmpty() }.joinToString(" · "))
      .setAllowedAuthenticators(authenticators)
    // Ekran kilidi izinliyken sistem kendi "PIN kullan" seçeneğini gösterir; negatif düğme yalnızca biyometri modunda.
    if (strongOnly) info.setNegativeButtonText("Ana parolayı kullan")
    prompt.authenticate(info.build())
  }

  @Suppress("DEPRECATION")
  private fun dataset(item: AutofillStore.Item, s: AutofillStore.Secret): Dataset {
    val rv = RemoteViews(packageName, android.R.layout.simple_list_item_1).apply { setTextViewText(android.R.id.text1, item.title) }
    val b = Dataset.Builder(rv)
    val user = s.username.ifEmpty { s.email }
    ids(EXTRA_USER_IDS).forEach { b.setValue(it, AutofillValue.forText(user)) }
    ids(EXTRA_PASS_IDS).forEach { b.setValue(it, AutofillValue.forText(s.password)) }
    return b.build()
  }

  @Suppress("DEPRECATION")
  private fun ids(key: String): List<AutofillId> =
    if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(key, AutofillId::class.java) ?: emptyList()
    else intent.getParcelableArrayListExtra<AutofillId>(key) ?: emptyList()

  private fun finishWith(ds: Dataset?) {
    if (ds != null) setResult(Activity.RESULT_OK, Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, ds))
    else setResult(Activity.RESULT_CANCELED)
    finish()
  }
}
