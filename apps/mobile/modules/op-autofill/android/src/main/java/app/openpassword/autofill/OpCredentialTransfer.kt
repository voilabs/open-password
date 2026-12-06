package app.openpassword.autofill

import android.app.Activity
import androidx.credentials.providerevents.ProviderEventsManager
import androidx.credentials.providerevents.exception.ImportCredentialsCancellationException
import androidx.credentials.providerevents.exception.ImportCredentialsException
import androidx.credentials.providerevents.exception.ImportCredentialsNoExportOptionException
import androidx.credentials.providerevents.transfer.CredentialTypes
import androidx.credentials.providerevents.transfer.ImportCredentialsRequest
import androidx.credentials.providerevents.transfer.KnownExtensions
import expo.modules.kotlin.exception.CodedException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Android credential transfer (FIDO CXP) alıcısı: sistem, aktarımı destekleyen sağlayıcıları
 * (Google Password Manager, Bitwarden…) listeler; kullanıcının seçtiği sağlayıcı verileri passkey'ler
 * dahil FIDO CXF JSON'u olarak verir. JSON'u çekirdek (`parseImportText`) kayıtlara çevirir.
 */
object OpCredentialTransfer {
  private val types = setOf(
    CredentialTypes.CREDENTIAL_TYPE_BASIC_AUTH,
    CredentialTypes.CREDENTIAL_TYPE_PUBLIC_KEY,
    CredentialTypes.CREDENTIAL_TYPE_TOTP,
    CredentialTypes.CREDENTIAL_TYPE_NOTE,
    CredentialTypes.CREDENTIAL_TYPE_CREDIT_CARD,
    CredentialTypes.CREDENTIAL_TYPE_ADDRESS,
    CredentialTypes.CREDENTIAL_TYPE_PERSON_NAME,
    CredentialTypes.CREDENTIAL_TYPE_CUSTOM_FIELDS,
    CredentialTypes.CREDENTIAL_TYPE_GENERATED_PASSWORD,
    CredentialTypes.CREDENTIAL_TYPE_SSH_KEY,
    CredentialTypes.CREDENTIAL_TYPE_API_KEY,
    CredentialTypes.CREDENTIAL_TYPE_WIFI,
  )

  /** CXF JSON; kullanıcı vazgeçerse null. */
  suspend fun import(activity: Activity): String? = withContext(Dispatchers.Main) {
    val request = ImportCredentialsRequest(types, setOf(KnownExtensions.KNOWN_EXTENSION_SHARED))
    try {
      ProviderEventsManager.create(activity).importCredentials(activity, request).response.responseJson
    } catch (e: ImportCredentialsCancellationException) {
      null
    } catch (e: ImportCredentialsNoExportOptionException) {
      throw CodedException("ERR_NO_EXPORTER", e.message ?: "No app can export credentials", e)
    } catch (e: ImportCredentialsException) {
      throw CodedException("ERR_CREDENTIAL_TRANSFER", e.message ?: e.javaClass.simpleName, e)
    }
  }
}
