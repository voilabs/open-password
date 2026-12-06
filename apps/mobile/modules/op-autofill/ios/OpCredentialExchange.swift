import AuthenticationServices
import ExpoModulesCore
import Foundation

/// iOS 26 Credential Exchange (FIDO CXP): başka bir parola yöneticisi "Verileri başka bir uygulamaya aktar"
/// ile Open Password'ü seçince sistem uygulamayı `ASCredentialExchangeActivity` ile açar ve
/// `ASCredentialImportToken` verir. Belirteç burada bekletilir; JS kasa açıkken
/// `takeCredentialExchange()` ile veriyi alır. Gelen veri JSONEncoder ile FIDO CXF JSON'una çevrilir
/// ve paylaşılan çekirdekteki `parseImportText` onu okur (passkey'ler dahil).
enum OPCredentialExchange {
  static let notification = Notification.Name("OPCredentialExchangeReceived")
  private static let lock = NSLock()
  private static var pending: UUID?

  static func receive(_ token: UUID) {
    lock.lock(); pending = token; lock.unlock()
    NotificationCenter.default.post(name: notification, object: nil)
  }

  static var hasPending: Bool { lock.lock(); defer { lock.unlock() }; return pending != nil }

  static func take() -> UUID? {
    lock.lock(); defer { lock.unlock() }
    let t = pending
    pending = nil
    return t
  }

  /// Bekleyen aktarımı CXF JSON'u olarak döndürür; yoksa ya da iOS 26 öncesiyse nil.
  static func fetchJSON() async throws -> String? {
    #if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      guard let token = take() else { return nil }
      let exported = try await ASCredentialImportManager().importCredentials(token: token)
      let encoder = JSONEncoder()
      encoder.dateEncodingStrategy = .secondsSince1970
      return String(decoding: try encoder.encode(exported), as: UTF8.self)
    }
    #endif
    return nil
  }
}

/// Uygulama temsilcisi aboneliği: sistemin verdiği aktarım etkinliğini yakalar.
public class OpCredentialExchangeAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, continue userActivity: NSUserActivity,
                          restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
    #if compiler(>=6.2)
    if #available(iOS 26.0, *), userActivity.activityType == ASCredentialExchangeActivity,
       let token = userActivity.userInfo?[ASCredentialImportToken] as? UUID {
      OPCredentialExchange.receive(token)
      return true
    }
    #endif
    return false
  }
}
