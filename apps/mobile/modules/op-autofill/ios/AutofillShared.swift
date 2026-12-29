// KOPYA — kaynak: targets/autofill/AutofillShared.swift (npm run autofill:rules). Elle düzenleme.
// Open Password — autofill paylaşılan çekirdek (uygulama modülü + Credential Provider uzantısı).
// KAYNAK: targets/autofill/AutofillShared.swift — modules/op-autofill/ios/ altındaki kopya
// `npm run autofill:rules` ile buradan üretilir; yalnızca burayı düzenle.
//
// Biçim ve kriptografi: src/lib/autofill/format.ts (uygulama yazar, burada okunur).
//   shared = ECDH(SE özel anahtarı, epk).x
//   key    = HKDF-SHA256(shared, salt: epk‖pub, info: "open-password/autofill/v1", 32)
//   ct     = AES-256-GCM(key, iv, aad: "<vaultId>/<entryId>")  (ct‖tag)

import AuthenticationServices
import CryptoKit
import Foundation
import LocalAuthentication
import Security

enum OPAutofill {
  static let appGroup = "group.app.openpassword.mobile"
  static let keyService = "app.openpassword.autofill"
  static let keyAccount = "se-key-v1"
  static let info = Data("open-password/autofill/v1".utf8)

  static var directory: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent("autofill", isDirectory: true)
  }
}

// MARK: - Anlık görüntü (format.ts ile aynı alanlar)

struct OPPasskeyIdentity: Codable {
  let credentialId: String
  let rpId: String
  let userName: String
  let userHandle: String
}

struct OPItem: Codable {
  let id: String
  let title: String
  let user: String
  let hosts: [String]
  let domains: [String]
  let packages: [String]
  let passkeys: [OPPasskeyIdentity]
  /// Site ikonu (data URL); eski dosyalarda yok.
  let icon: String?
  let iv: String
  let ct: String
}

struct OPSnapshot: Codable {
  let v: Int
  let vaultId: String
  let vaultName: String
  let epk: String
  let items: [OPItem]
}

struct OPSecret: Codable {
  struct Passkey: Codable { let credentialId: String; let privateKey: String }
  let username: String
  let email: String
  let password: String
  let totp: String?
  let passkeys: [Passkey]?
}

enum OPError: Error { case noKey, noContainer, badData, notFound }

// MARK: - Secure Enclave anahtarı

enum OPKeyStore {
  private static func query() -> [String: Any] {
    // Erişim grubu belirtilmez: varsayılan grup = entitlements'taki ilk keychain-access-groups
    // (uygulama ve uzantıda aynı paylaşılan grup).
    [kSecClass as String: kSecClassGenericPassword,
     kSecAttrService as String: OPAutofill.keyService,
     kSecAttrAccount as String: OPAutofill.keyAccount]
  }

  /// Opak Secure Enclave anahtar blob'u (yalnızca bu cihazın SE'sinde işe yarar).
  static func loadBlob() -> Data? {
    var q = query()
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: AnyObject?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
    return out as? Data
  }

  /// Yoksa üretir; açık anahtarı (x963, 65 bayt) döndürür. Üretmek biyometri istemez.
  static func ensureKey() throws -> Data {
    if let blob = loadBlob(), let key = try? SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: blob) {
      return key.publicKey.x963Representation
    }
    var err: Unmanaged<CFError>?
    // yalnızca Face ID / Touch ID; cihaz kodu yedeği YOK
    guard let ac = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, [.privateKeyUsage, .biometryAny], &err) else {
      throw err!.takeRetainedValue() as Error
    }
    let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: ac)
    var add = query()
    add[kSecValueData as String] = key.dataRepresentation
    add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
    SecItemDelete(query() as CFDictionary)
    let st = SecItemAdd(add as CFDictionary, nil)
    guard st == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(st)) }
    return key.publicKey.x963Representation
  }

  /// Kullanımı yalnızca biyometri ister (context ile tek istem).
  static func privateKey(context: LAContext) throws -> SecureEnclave.P256.KeyAgreement.PrivateKey {
    guard let blob = loadBlob() else { throw OPError.noKey }
    return try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: blob, authenticationContext: context)
  }

  static func delete() { SecItemDelete(query() as CFDictionary) }
}

// MARK: - Depo

enum OPStore {
  static func loadAll() -> [OPSnapshot] {
    guard let dir = OPAutofill.directory,
          let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return [] }
    return files.filter { $0.lastPathComponent.hasPrefix("vault-") && $0.pathExtension == "json" }
      .compactMap { try? JSONDecoder().decode(OPSnapshot.self, from: Data(contentsOf: $0)) }
      .filter { $0.v == 1 }
  }

  static func find(recordIdentifier: String) -> (OPSnapshot, OPItem)? {
    let parts = recordIdentifier.split(separator: "/", maxSplits: 1).map(String.init)
    guard parts.count == 2 else { return nil }
    for s in loadAll() where s.vaultId == parts[0] {
      if let it = s.items.first(where: { $0.id == parts[1] }) { return (s, it) }
    }
    return nil
  }

  static func decrypt(_ snap: OPSnapshot, _ item: OPItem, key: SecureEnclave.P256.KeyAgreement.PrivateKey) throws -> OPSecret {
    guard let epkData = Data(base64Encoded: snap.epk), let iv = Data(base64Encoded: item.iv),
          let ct = Data(base64Encoded: item.ct), ct.count > 16 else { throw OPError.badData }
    let epk = try P256.KeyAgreement.PublicKey(x963Representation: epkData)
    let shared = try key.sharedSecretFromKeyAgreement(with: epk)
    let sym = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: epkData + key.publicKey.x963Representation,
                                             sharedInfo: OPAutofill.info, outputByteCount: 32)
    let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: ct.dropLast(16), tag: ct.suffix(16))
    let pt = try AES.GCM.open(box, using: sym, authenticating: Data("\(snap.vaultId)/\(item.id)".utf8))
    return try JSONDecoder().decode(OPSecret.self, from: pt)
  }
}

// MARK: - Son kullanım

/// When each entry was last filled on this device: entry id → epoch ms. No names or sites.
enum OPUsage {
  private static var file: URL? { OPAutofill.directory?.appendingPathComponent("used.json") }

  static func json() -> String {
    guard let file, let data = try? Data(contentsOf: file) else { return "{}" }
    return String(decoding: data, as: UTF8.self)
  }

  static func mark(_ id: String) {
    guard let file else { return }
    var all = (try? JSONDecoder().decode([String: Double].self, from: Data(json().utf8))) ?? [:]
    all[id] = (Date().timeIntervalSince1970 * 1000).rounded()
    guard let data = try? JSONEncoder().encode(all) else { return }
    try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
}

// MARK: - Eşleştirme (src/core/url.ts ile aynı kurallar)

enum OPMatch {
  static func isIp(_ h: String) -> Bool {
    h.contains(":") || h.range(of: #"^\d{1,3}(\.\d{1,3}){3}$"#, options: .regularExpression) != nil
  }

  /// Public Suffix List: an exception rule wins, otherwise the longest rule, otherwise the last label.
  static func publicSuffix(_ host: String) -> String {
    let p = host.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
    for i in 0..<max(p.count - 1, 0) {
      if PSL_RULES.contains("!" + p[i...].joined(separator: ".")) { return p[(i + 1)...].joined(separator: ".") }
    }
    for i in 0..<p.count {
      let candidate = p[i...].joined(separator: ".")
      if PSL_RULES.contains(candidate) { return candidate }
      if i + 1 < p.count && PSL_RULES.contains("*." + p[(i + 1)...].joined(separator: ".")) { return candidate }
    }
    return p.last ?? host
  }

  static func registrable(_ host: String) -> String {
    if isIp(host) || host == "localhost" { return host }
    let suffix = publicSuffix(host)
    if suffix == host { return host }
    let rest = host.dropLast(suffix.count + 1)
    let label = rest.split(separator: ".", omittingEmptySubsequences: false).last.map(String.init) ?? String(rest)
    return label + "." + suffix
  }

  /// Sistemin verdiği hizmet kimliğinden ana bilgisayar; yalnızca HTTPS (veya şemasız alan adı).
  static func host(of id: ASCredentialServiceIdentifier) -> String? {
    let raw = id.identifier.trimmingCharacters(in: .whitespaces)
    if id.type == .URL || raw.contains("://") {
      guard let u = URL(string: raw), u.scheme?.lowercased() == "https", let h = u.host else { return nil }
      return h.lowercased()
    }
    return raw.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "."))
  }

  enum Quality: Int { case exact = 2, domain = 1 }

  static func quality(_ item: OPItem, host: String) -> Quality? {
    if item.hosts.contains(host) { return .exact }
    return item.domains.contains(registrable(host)) ? .domain : nil
  }

  /// Eşleşen kayıtlar, önce tam eşleşme.
  static func matches(_ snaps: [OPSnapshot], ids: [ASCredentialServiceIdentifier]) -> [(OPSnapshot, OPItem)] {
    let hosts = ids.compactMap(host(of:))
    var out: [(OPSnapshot, OPItem, Int)] = []
    for s in snaps {
      for it in s.items {
        let q = hosts.compactMap { quality(it, host: $0)?.rawValue }.max()
        if let q { out.append((s, it, q)) }
      }
    }
    return out.sorted { $0.2 > $1.2 }.map { ($0.0, $0.1) }
  }
}

// MARK: - Sistem kimlik listesi (yalnızca site + kullanıcı adı; sır yok)

enum OPIdentities {
  static func rebuild() async {
    let store = ASCredentialIdentityStore.shared
    guard await store.state().isEnabled else { return }
    let snaps = OPStore.loadAll()
    if #available(iOS 17.0, *) {
      var ids: [ASCredentialIdentity] = []
      for s in snaps {
        for it in s.items {
          let rec = "\(s.vaultId)/\(it.id)"
          if !it.user.isEmpty || !it.hosts.isEmpty {
            for h in it.hosts {
              ids.append(ASPasswordCredentialIdentity(serviceIdentifier: ASCredentialServiceIdentifier(identifier: h, type: .domain), user: it.user, recordIdentifier: rec))
            }
          }
          for p in it.passkeys {
            guard let cid = Data(base64URL: p.credentialId), let uh = Data(base64URL: p.userHandle) else { continue }
            ids.append(ASPasskeyCredentialIdentity(relyingPartyIdentifier: p.rpId, userName: p.userName, credentialID: cid, userHandle: uh, recordIdentifier: rec))
          }
        }
      }
      try? await store.replaceCredentialIdentities(ids)
    } else {
      var ids: [ASPasswordCredentialIdentity] = []
      for s in snaps {
        for it in s.items {
          for h in it.hosts {
            ids.append(ASPasswordCredentialIdentity(serviceIdentifier: ASCredentialServiceIdentifier(identifier: h, type: .domain), user: it.user, recordIdentifier: "\(s.vaultId)/\(it.id)"))
          }
        }
      }
      try? await store.replaceCredentialIdentities(with: ids)
    }
  }

  static func clear() async {
    try? await ASCredentialIdentityStore.shared.removeAllCredentialIdentities()
  }
}

extension Data {
  init?(base64URL s: String) {
    var b = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while b.count % 4 != 0 { b += "=" }
    self.init(base64Encoded: b)
  }
}
