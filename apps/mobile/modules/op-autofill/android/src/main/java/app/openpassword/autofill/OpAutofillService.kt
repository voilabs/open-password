package app.openpassword.autofill

import android.app.PendingIntent
import android.app.assist.AssistStructure
import android.content.Intent
import android.os.Build
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.SaveCallback
import android.service.autofill.SaveRequest
import android.text.InputType
import android.view.View
import android.view.autofill.AutofillId
import android.widget.RemoteViews
import java.util.concurrent.Executors

/**
 * Android autofill servisi. Önerilerde yalnızca başlık + hesap adı görünür (şifreli dosyanın açık alanları);
 * kullanıcı birini seçince [AutofillAuthActivity] biyometri ister ve yalnızca o kaydı çözer.
 * Web sayfalarında yalnızca HTTPS; uygulamalarda android:// bağlantısı veya doğrulanmış Digital Asset Links.
 */
class OpAutofillService : AutofillService() {
  private val io = Executors.newSingleThreadExecutor()

  private class Fields {
    val user = mutableListOf<AutofillId>()
    val pass = mutableListOf<AutofillId>()
    var webDomain: String? = null
    var webScheme: String? = null
  }

  override fun onFillRequest(request: FillRequest, cancellationSignal: CancellationSignal, callback: FillCallback) {
    if (!AutofillStore.supported || !AutofillStore.hasKey()) return callback.onSuccess(null)
    val structure = request.fillContexts.lastOrNull()?.structure ?: return callback.onSuccess(null)
    val pkg = structure.activityComponent.packageName
    if (pkg == packageName) return callback.onSuccess(null)

    val f = Fields()
    for (i in 0 until structure.windowNodeCount) walk(structure.getWindowNodeAt(i).rootViewNode, f)
    if (f.pass.isEmpty() && f.user.isEmpty()) return callback.onSuccess(null)

    io.execute {
      try {
        val items = AutofillStore.loadAll(this)
        val matched: List<AutofillStore.Item> = if (f.webDomain != null) {
          // Tarayıcı / WebView: yalnızca HTTPS
          if (f.webScheme != null && !f.webScheme.equals("https", ignoreCase = true)) emptyList()
          else {
            val host = f.webDomain!!.lowercase().trimEnd('.')
            items.map { it to AutofillStore.quality(it, host) }.filter { it.second > 0 }.sortedByDescending { it.second }.map { it.first }
          }
        } else {
          val explicit = items.filter { pkg.lowercase() in it.packages }
          explicit.ifEmpty {
            val domain = if (cancellationSignal.isCanceled) null else AutofillStore.verifiedDomainFor(this, pkg)
            if (domain == null) emptyList() else items.filter { AutofillStore.quality(it, domain) > 0 }
          }
        }
        if (cancellationSignal.isCanceled) return@execute
        if (matched.isEmpty()) return@execute callback.onSuccess(null)

        val resp = FillResponse.Builder()
        matched.take(6).forEachIndexed { idx, item -> resp.addDataset(lockedDataset(item, f, idx)) }
        callback.onSuccess(resp.build())
      } catch (e: Exception) {
        callback.onFailure(e.message)
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun lockedDataset(item: AutofillStore.Item, f: Fields, idx: Int): Dataset {
    val rv = RemoteViews(packageName, android.R.layout.simple_list_item_1).apply {
      setTextViewText(android.R.id.text1, listOf(item.title, item.user).filter { it.isNotEmpty() }.joinToString(" · ") + "  🔒")
    }
    val intent = Intent(this, AutofillAuthActivity::class.java).apply {
      putExtra(AutofillAuthActivity.EXTRA_VAULT, item.vaultId)
      putExtra(AutofillAuthActivity.EXTRA_ITEM, item.id)
      putParcelableArrayListExtra(AutofillAuthActivity.EXTRA_USER_IDS, ArrayList(f.user))
      putParcelableArrayListExtra(AutofillAuthActivity.EXTRA_PASS_IDS, ArrayList(f.pass))
    }
    val flags = PendingIntent.FLAG_CANCEL_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    val pi = PendingIntent.getActivity(this, item.id.hashCode() + idx, intent, flags)
    val b = Dataset.Builder(rv)
    // Değerler kimlik doğrulamadan sonra doldurulur; burada yalnızca alanlar bağlanır.
    for (id in f.user + f.pass) b.setValue(id, null, rv)
    b.setAuthentication(pi.intentSender)
    return b.build()
  }

  private fun walk(n: AssistStructure.ViewNode, f: Fields) {
    if (f.webDomain == null && !n.webDomain.isNullOrEmpty()) {
      f.webDomain = n.webDomain
      if (Build.VERSION.SDK_INT >= 28) f.webScheme = n.webScheme
    }
    val id = n.autofillId
    if (id != null && n.autofillType == View.AUTOFILL_TYPE_TEXT && n.visibility == View.VISIBLE) {
      when (kind(n)) {
        1 -> f.user += id
        2 -> f.pass += id
      }
    }
    for (i in 0 until n.childCount) walk(n.getChildAt(i), f)
  }

  /** 1 = kullanıcı adı / e-posta, 2 = parola, 0 = diğer. */
  private fun kind(n: AssistStructure.ViewNode): Int {
    val hints = n.autofillHints?.map { it.lowercase() } ?: emptyList()
    if (hints.any { it.contains("password") }) return 2
    if (hints.any { it.contains("username") || it.contains("email") }) return 1
    val t = n.inputType
    val variation = t and InputType.TYPE_MASK_VARIATION
    if ((t and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT &&
      (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)) return 2
    if ((t and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_NUMBER && variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD) return 2
    if (variation == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS || variation == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS) return 1
    val html = n.htmlInfo
    if (html != null && html.tag.equals("input", ignoreCase = true)) {
      val type = html.attributes?.firstOrNull { it.first.equals("type", ignoreCase = true) }?.second?.lowercase()
      if (type == "password") return 2
      if (type == "email") return 1
    }
    val text = listOfNotNull(n.idEntry, n.hint, n.contentDescription?.toString()).joinToString(" ").lowercase()
    if (Regex("pass|şifre|parola|sifre").containsMatchIn(text)) return 2
    if (Regex("user|email|e-mail|login|kullanıcı|eposta|e-posta|account").containsMatchIn(text)) return 1
    return 0
  }

  // Kaydetme önerisi şimdilik yok (kayıt uygulamada eklenir).
  override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) = callback.onSuccess()
}
