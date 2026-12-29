import AuthenticationServices
import ExpoModulesCore

/// Uygulama ↔ autofill köprüsü: anahtar üretimi, şifreli anlık görüntü yazımı, durum, ayarlar.
/// Kasa anahtarı / ana parola buraya hiç gelmez; yalnızca zaten şifrelenmiş JSON.
public class OpAutofillModule: Module {
  private var exchangeObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("OpAutofill")

    Events("onCredentialExchange")

    OnStartObserving {
      self.exchangeObserver = NotificationCenter.default.addObserver(forName: OPCredentialExchange.notification, object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onCredentialExchange", [:])
      }
    }

    OnStopObserving {
      if let o = self.exchangeObserver { NotificationCenter.default.removeObserver(o) }
      self.exchangeObserver = nil
    }

    /// iOS 26 Credential Exchange: başka bir uygulamadan gelen veri bekliyor mu?
    Function("hasCredentialExchange") { () -> Bool in
      OPCredentialExchange.hasPending
    }

    /// Bekleyen aktarımı FIDO CXF JSON'u olarak verir (yoksa null). Belirteç tek kullanımlıktır.
    AsyncFunction("takeCredentialExchange") { () async throws -> String? in
      try await OPCredentialExchange.fetchJSON()
    }

    Function("isSupported") { () -> Bool in
      OPAutofill.directory != nil
    }

    AsyncFunction("getStatus") { () async -> [String: Any] in
      let enabled = await ASCredentialIdentityStore.shared.state().isEnabled
      return ["supported": OPAutofill.directory != nil, "enabled": enabled, "hasKey": OPKeyStore.loadBlob() != nil]
    }

    /// Secure Enclave anahtar çiftini (yoksa) üretir; açık anahtarı base64 (x963) döndürür.
    AsyncFunction("ensureKey") { () throws -> String in
      try OPKeyStore.ensureKey().base64EncodedString()
    }

    AsyncFunction("writeVault") { (vaultId: String, json: String) async throws in
      guard let dir = OPAutofill.directory else { throw OPError.noContainer }
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let safe = vaultId.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
      // Dosya koruması: cihaz ilk kilit açılışına kadar şifreli (zaten içerik de şifreli)
      try Data(json.utf8).write(to: dir.appendingPathComponent("vault-\(safe).json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      await OPIdentities.rebuild()
    }

    AsyncFunction("removeVault") { (vaultId: String) async in
      let safe = vaultId.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
      if let dir = OPAutofill.directory { try? FileManager.default.removeItem(at: dir.appendingPathComponent("vault-\(safe).json")) }
      await OPIdentities.rebuild()
    }

    /// Autofill kapatılınca: anahtar, dosyalar ve sistem kimlik listesi silinir.
    AsyncFunction("reset") { () async in
      if let dir = OPAutofill.directory { try? FileManager.default.removeItem(at: dir) }
      OPKeyStore.delete()
      await OPIdentities.clear()
    }

    // iOS'ta ekran kilidi yedeği yok (yalnızca Face ID / Touch ID); Android ile aynı API için boş.
    AsyncFunction("setLockFallback") { (_: Bool) in }

    /// Entry id → time of the last fill by the extension (epoch ms), as JSON.
    AsyncFunction("getUsage") { () -> String in
      OPUsage.json()
    }

    AsyncFunction("openSettings") { () async -> Bool in
      if #available(iOS 17.0, *) {
        do { try await ASSettingsHelper.openCredentialProviderAppSettings(); return true } catch { return false }
      }
      return false
    }
  }
}
