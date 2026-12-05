// Open Password — iOS AutoFill Credential Provider uzantısı.
// Parolaları ve (iOS 17+) geçiş anahtarlarını doldurur. Sırlar yalnızca kullanıcı seçtikten ve
// Face ID / cihaz kodu onayından sonra, Secure Enclave anahtarıyla, yalnızca seçilen kayıt için çözülür.

import AuthenticationServices
import CryptoKit
import LocalAuthentication
import SwiftUI

final class CredentialProviderViewController: ASCredentialProviderViewController {
  private var host: UIHostingController<CredentialListView>?

  // MARK: Liste

  override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
    let snaps = OPStore.loadAll()
    let matched = OPMatch.matches(snaps, ids: serviceIdentifiers)
    let all = snaps.flatMap { s in s.items.map { (s, $0) } }
    show(title: serviceIdentifiers.compactMap(OPMatch.host(of:)).first ?? "Open Password",
         matched: matched, all: all) { [weak self] snap, item in
      self?.fillPassword(snap, item)
    }
  }

  @available(iOS 17.0, *)
  override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier],
                                      requestParameters: ASPasskeyCredentialRequestParameters) {
    let snaps = OPStore.loadAll()
    let rp = requestParameters.relyingPartyIdentifier
    let allowed = Set(requestParameters.allowedCredentials.map { $0.base64URL })
    let pk = snaps.flatMap { s in
      s.items.filter { it in it.passkeys.contains { $0.rpId == rp && (allowed.isEmpty || allowed.contains($0.credentialId)) } }.map { (s, $0) }
    }
    if !pk.isEmpty {
      show(title: rp, matched: pk, all: []) { [weak self] snap, item in
        guard let p = item.passkeys.first(where: { $0.rpId == rp }) else { return }
        self?.assertPasskey(snap, item, passkey: p, rpId: rp, clientDataHash: requestParameters.clientDataHash)
      }
    } else {
      prepareCredentialList(for: serviceIdentifiers)
    }
  }

  // MARK: Klavye üstü öneri (QuickType) → her zaman kullanıcı onayı gerekir

  override func provideCredentialWithoutUserInteraction(for credentialIdentity: ASPasswordCredentialIdentity) {
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userInteractionRequired.rawValue))
  }

  @available(iOS 17.0, *)
  override func provideCredentialWithoutUserInteraction(for credentialRequest: ASCredentialRequest) {
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userInteractionRequired.rawValue))
  }

  override func prepareInterfaceToProvideCredential(for credentialIdentity: ASPasswordCredentialIdentity) {
    guard let rec = credentialIdentity.recordIdentifier, let (s, it) = OPStore.find(recordIdentifier: rec) else { return fail(.credentialIdentityNotFound) }
    fillPassword(s, it)
  }

  @available(iOS 17.0, *)
  override func prepareInterfaceToProvideCredential(for credentialRequest: ASCredentialRequest) {
    guard let rec = credentialRequest.credentialIdentity.recordIdentifier, let (s, it) = OPStore.find(recordIdentifier: rec) else { return fail(.credentialIdentityNotFound) }
    if let req = credentialRequest as? ASPasskeyCredentialRequest, let id = credentialRequest.credentialIdentity as? ASPasskeyCredentialIdentity {
      let cid = id.credentialID.base64URL
      guard let p = it.passkeys.first(where: { $0.credentialId == cid }) else { return fail(.credentialIdentityNotFound) }
      assertPasskey(s, it, passkey: p, rpId: id.relyingPartyIdentifier, clientDataHash: req.clientDataHash)
    } else {
      fillPassword(s, it)
    }
  }

  override func prepareInterfaceForExtensionConfiguration() {
    let v = UIHostingController(rootView: SetupView { [weak self] in self?.extensionContext.completeExtensionConfigurationRequest() })
    embed(v)
  }

  // MARK: Doldurma

  /// Yalnızca biyometri (uygulamadaki kural: cihaz kodu yedeği yok). "Ana parolayı kullan" seçilirse
  /// uzantı ana parolayı ASLA istemez; kullanıcıyı uygulamada ana parolayla açmaya yönlendirir.
  private func unlock(_ reason: String, _ then: @escaping (SecureEnclave.P256.KeyAgreement.PrivateKey) -> Void) {
    let ctx = LAContext()
    ctx.localizedFallbackTitle = "Ana parolayı kullan"
    ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) { ok, err in
      DispatchQueue.main.async {
        if !ok {
          let code = (err as? LAError)?.code
          if code == .userFallback || code == .biometryLockout || code == .biometryNotAvailable || code == .biometryNotEnrolled {
            return self.showMasterPasswordHint()
          }
          return self.fail(.userCanceled)
        }
        guard let key = try? OPKeyStore.privateKey(context: ctx) else { return self.fail(.failed) }
        then(key)
      }
    }
  }

  private func showMasterPasswordHint() {
    embed(UIHostingController(rootView: MasterPasswordHintView { [weak self] in self?.fail(.userCanceled) }))
  }

  private func fillPassword(_ snap: OPSnapshot, _ item: OPItem) {
    unlock(item.title) { key in
      guard let sec = try? OPStore.decrypt(snap, item, key: key) else { return self.fail(.failed) }
      let user = sec.username.isEmpty ? sec.email : sec.username
      self.extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: user, password: sec.password))
    }
  }

  @available(iOS 17.0, *)
  private func assertPasskey(_ snap: OPSnapshot, _ item: OPItem, passkey: OPPasskeyIdentity, rpId: String, clientDataHash: Data) {
    unlock(rpId) { key in
      guard let sec = try? OPStore.decrypt(snap, item, key: key),
            let pkcs8 = sec.passkeys?.first(where: { $0.credentialId == passkey.credentialId }).flatMap({ Data(base64URL: $0.privateKey) }),
            let signer = try? P256.Signing.PrivateKey(derRepresentation: pkcs8),
            let cid = Data(base64URL: passkey.credentialId), let uh = Data(base64URL: passkey.userHandle) else { return self.fail(.failed) }
      // authenticatorData = rpIdHash ‖ flags (UP|UV|BE|BS) ‖ signCount(0) — eklentiyle aynı (senkronlu geçiş anahtarı)
      var auth = Data(SHA256.hash(data: Data(rpId.utf8)))
      auth.append(0x1D)
      auth.append(contentsOf: [0, 0, 0, 0])
      guard let sig = try? signer.signature(for: auth + clientDataHash).derRepresentation else { return self.fail(.failed) }
      let cred = ASPasskeyAssertionCredential(userHandle: uh, relyingParty: rpId, signature: sig, clientDataHash: clientDataHash, authenticatorData: auth, credentialID: cid)
      self.extensionContext.completeAssertionRequest(using: cred)
    }
  }

  // MARK: Yardımcılar

  private func fail(_ code: ASExtensionError.Code) {
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: code.rawValue))
  }

  private func show(title: String, matched: [(OPSnapshot, OPItem)], all: [(OPSnapshot, OPItem)], pick: @escaping (OPSnapshot, OPItem) -> Void) {
    let view = CredentialListView(title: title, matched: matched.map(Row.init), all: all.map(Row.init),
                                  onPick: { pick($0.snap, $0.item) },
                                  onCancel: { [weak self] in self?.fail(.userCanceled) })
    let h = UIHostingController(rootView: view)
    host = h
    embed(h)
  }

  private func embed(_ vc: UIViewController) {
    addChild(vc)
    vc.view.frame = view.bounds
    vc.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(vc.view)
    vc.didMove(toParent: self)
  }
}

// MARK: - Arayüz (yalnızca açık alanlar: başlık, hesap adı, kasa adı)

struct Row: Identifiable {
  let snap: OPSnapshot
  let item: OPItem
  var id: String { "\(snap.vaultId)/\(item.id)" }
  init(_ p: (OPSnapshot, OPItem)) { snap = p.0; item = p.1 }
}

struct CredentialListView: View {
  let title: String
  let matched: [Row]
  let all: [Row]
  let onPick: (Row) -> Void
  let onCancel: () -> Void
  @State private var query = ""

  private var others: [Row] {
    let q = query.lowercased()
    let ids = Set(matched.map(\.id))
    return all.filter { !ids.contains($0.id) && (q.isEmpty || $0.item.title.lowercased().contains(q) || $0.item.user.lowercased().contains(q) || $0.item.hosts.contains { $0.contains(q) }) }
  }

  var body: some View {
    NavigationStack {
      List {
        if !matched.isEmpty {
          Section(title) { ForEach(matched) { cell($0) } }
        }
        if !all.isEmpty {
          Section { ForEach(others) { cell($0) } }
        }
        if matched.isEmpty && all.isEmpty {
          Text("Open Password'ü açıp Ayarlar → Otomatik doldurma'yı etkinleştir.").foregroundStyle(.secondary)
        }
      }
      .searchable(text: $query)
      .navigationTitle("Open Password")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button(role: .cancel, action: onCancel) { Image(systemName: "xmark") } } }
      .tint(Color(red: 0.384, green: 0.157, blue: 0.91))
    }
  }

  private func cell(_ r: Row) -> some View {
    Button { onPick(r) } label: {
      HStack(spacing: 12) {
        ZStack {
          RoundedRectangle(cornerRadius: 10).fill(Color.accentColor.opacity(0.15)).frame(width: 36, height: 36)
          Text(String(r.item.title.prefix(1)).uppercased()).font(.headline).foregroundStyle(Color.accentColor)
        }
        VStack(alignment: .leading, spacing: 2) {
          Text(r.item.title).font(.body.weight(.semibold)).foregroundStyle(.primary)
          Text([r.item.user, r.snap.vaultName].filter { !$0.isEmpty }.joined(separator: " · ")).font(.footnote).foregroundStyle(.secondary)
        }
        Spacer()
        Image(systemName: r.item.passkeys.isEmpty ? "key.fill" : "person.badge.key.fill").foregroundStyle(.secondary)
      }
    }
  }
}

/// Biyometri başarısızsa: ana parola yalnızca uygulamada girilir (uzantı ana parolayı görmez).
struct MasterPasswordHintView: View {
  let close: () -> Void
  var body: some View {
    VStack(spacing: 16) {
      Image(systemName: "lock.shield").font(.system(size: 48)).foregroundStyle(.tint)
      Text("Ana parolayı kullan").font(.title2.bold())
      Text("Face ID doğrulanamadı. Open Password uygulamasını açıp kasanın kilidini ana parolanla aç, sonra parolayı uygulamadan kopyala ya da Face ID ile yeniden dene.")
        .multilineTextAlignment(.center).foregroundStyle(.secondary)
      Button("Tamam", action: close).buttonStyle(.borderedProminent)
    }
    .padding(32)
    .tint(Color(red: 0.384, green: 0.157, blue: 0.91))
  }
}

struct SetupView: View {
  let done: () -> Void
  var body: some View {
    VStack(spacing: 16) {
      Image(systemName: "key.viewfinder").font(.system(size: 48)).foregroundStyle(.tint)
      Text("Open Password hazır").font(.title2.bold())
      Text("Doldurma için uygulamada Ayarlar → Otomatik doldurma açık olmalı. Kayıtların güncel listesi uygulamayı her açtığında eşitlenir.")
        .multilineTextAlignment(.center).foregroundStyle(.secondary)
      Button("Tamam", action: done).buttonStyle(.borderedProminent)
    }
    .padding(32)
    .tint(Color(red: 0.384, green: 0.157, blue: 0.91))
  }
}

extension Data {
  var base64URL: String {
    base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }
}
