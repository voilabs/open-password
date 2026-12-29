package app.openpassword.autofill

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.view.autofill.AutofillManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Uygulama ↔ autofill köprüsü. Kasa anahtarı / ana parola buraya gelmez; yalnızca şifreli JSON. */
class OpAutofillModule : Module() {
  private val ctx get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("OpAutofill")

    Function("isSupported") { AutofillStore.supported }

    AsyncFunction("getStatus") {
      val am = ctx.getSystemService(AutofillManager::class.java)
      mapOf(
        "supported" to AutofillStore.supported,
        "enabled" to (am?.hasEnabledAutofillServices() == true),
        "hasKey" to AutofillStore.hasKey(),
      )
    }

    AsyncFunction("ensureKey") {
      if (!AutofillStore.supported) throw IllegalStateException("Android 12+ gerekir")
      android.util.Base64.encodeToString(AutofillStore.ensureKey(), android.util.Base64.NO_WRAP)
    }

    AsyncFunction("writeVault") { vaultId: String, json: String -> AutofillStore.writeVault(ctx, vaultId, json) }

    AsyncFunction("removeVault") { vaultId: String -> AutofillStore.removeVault(ctx, vaultId) }

    AsyncFunction("reset") { AutofillStore.reset(ctx) }

    AsyncFunction("setLockFallback") { on: Boolean -> AutofillStore.setLockFallback(ctx, on) }

    AsyncFunction("getUsage") { -> AutofillStore.usage(ctx) }

    AsyncFunction("openSettings") {
      val intent = Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:${ctx.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      runCatching { ctx.startActivity(intent) }.isSuccess
    }

    // Credential transfer: Google Password Manager gibi bir sağlayıcıdan CXF JSON'u (vazgeçilirse null)
    AsyncFunction("importCredentials") Coroutine { ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      OpCredentialTransfer.import(activity)
    }
  }
}
