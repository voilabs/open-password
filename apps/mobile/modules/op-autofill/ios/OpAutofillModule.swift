import AuthenticationServices
import ExpoModulesCore

/// Uygulama ↔ autofill köprüsü: anahtar üretimi, şifreli anlık görüntü yazımı, durum, ayarlar.
/// Kasa anahtarı / ana parola buraya hiç gelmez; yalnızca zaten şifrelenmiş JSON.
public class OpAutofillModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpAutofill")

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

    AsyncFunction("openSettings") { () async -> Bool in
      if #available(iOS 17.0, *) {
        do { try await ASSettingsHelper.openCredentialProviderAppSettings(); return true } catch { return false }
      }
      return false
    }
  }
}
