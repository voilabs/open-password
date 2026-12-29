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
    ctx.localizedFallbackTitle = L.useMaster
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
      OPUsage.mark(item.id)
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
      OPUsage.mark(item.id)
      self.extensionContext.completeAssertionRequest(using: cred)
    }
  }

  // MARK: Yardımcılar

  private func fail(_ code: ASExtensionError.Code) {
    extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: code.rawValue))
  }

  private func show(title: String, matched: [(OPSnapshot, OPItem)], all: [(OPSnapshot, OPItem)], pick: @escaping (OPSnapshot, OPItem) -> Void) {
    let view = CredentialListView(title: title, matched: matched.map(Row.init), all: all.map(Row.init),
                                  showsVault: Set((matched + all).map { $0.0.vaultId }).count > 1,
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

// MARK: - Metinler (uzantı uygulamanın çevirilerine erişemez: Türkçe, diğer dillerde İngilizce)

enum L {
  private static let tr = Locale.preferredLanguages.first?.lowercased().hasPrefix("tr") ?? false
  static let useMaster = tr ? "Ana parolayı kullan" : "Use master password"
  static let search = tr ? "Kayıtlarda ara" : "Search logins"
  static let cancel = tr ? "Vazgeç" : "Cancel"
  static let done = tr ? "Tamam" : "Done"
  static let all = tr ? "Tüm kayıtlar" : "All logins"
  static let others = tr ? "Diğer kayıtlar" : "Other logins"
  static let results = tr ? "Sonuçlar" : "Results"
  static let noUser = tr ? "Kullanıcı adı yok" : "No username"
  static let noResults = tr ? "Sonuç yok" : "No results"
  static let noResultsText = tr ? "Başka bir ad, kullanıcı adı ya da site dene." : "Try another name, username or site."
  static let empty = tr ? "Henüz kayıt yok" : "No logins yet"
  static let emptyText = tr ? "Open Password'ü açıp Ayarlar → Otomatik doldurma'yı etkinleştir." : "In the Open Password app, turn on Settings → Autofill."
  static func noneFor(_ site: String) -> String { tr ? "\(site) için kayıt bulunamadı" : "No login found for \(site)" }
  static let hintText = tr
    ? "Face ID doğrulanamadı. Open Password uygulamasını açıp kasanın kilidini ana parolanla aç, sonra parolayı uygulamadan kopyala ya da Face ID ile yeniden dene."
    : "Face ID could not confirm it was you. Open the Open Password app and unlock the vault with your master password, then copy the password from there or try Face ID again."
  static let ready = tr ? "Open Password hazır" : "Open Password is ready"
  static let readyText = tr
    ? "Doldurma için uygulamada Ayarlar → Otomatik doldurma açık olmalı. Kayıtların güncel listesi uygulamayı her açtığında eşitlenir."
    : "To fill passwords, keep Settings → Autofill on in the app. The list of logins is updated each time you open the app."
}

// MARK: - Arayüz (yalnızca açık alanlar: başlık, hesap adı, kasa adı, site ikonu)
//
// Uygulamadaki kasa listesiyle aynı görünüm. Yazılar bilerek Color.primary / Color.secondary:
// düğme içinde .primary / .secondary vurgu renginden türer ve bütün satır mora boyanır.

enum Look {
  static let accent = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark
    ? UIColor(red: 0.541, green: 0.376, blue: 1, alpha: 1)
    : UIColor(red: 0.384, green: 0.157, blue: 0.91, alpha: 1) })
  static let page = Color(uiColor: .systemGroupedBackground)
  static let card = Color(uiColor: .secondarySystemGroupedBackground)
  static let pressed = Color(uiColor: .systemGray5)
  static let fill = Color(uiColor: .tertiarySystemFill)
}

struct Row: Identifiable {
  let snap: OPSnapshot
  let item: OPItem
  var id: String { "\(snap.vaultId)/\(item.id)" }
  init(_ p: (OPSnapshot, OPItem)) { snap = p.0; item = p.1 }

  func matches(_ q: String) -> Bool {
    item.title.localizedCaseInsensitiveContains(q) || item.user.localizedCaseInsensitiveContains(q)
      || item.hosts.contains { $0.localizedCaseInsensitiveContains(q) }
  }
}

struct CredentialListView: View {
  let title: String
  let matched: [Row]
  let others: [Row]
  let showsVault: Bool
  let onPick: (Row) -> Void
  let onCancel: () -> Void
  @State private var query = ""

  init(title: String, matched: [Row], all: [Row], showsVault: Bool, onPick: @escaping (Row) -> Void, onCancel: @escaping () -> Void) {
    self.title = title
    self.matched = matched
    let ids = Set(matched.map(\.id))
    self.others = all.filter { !ids.contains($0.id) }
      .sorted { $0.item.title.localizedCaseInsensitiveCompare($1.item.title) == .orderedAscending }
    self.showsVault = showsVault
    self.onPick = onPick
    self.onCancel = onCancel
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 24) { content }
          .padding(.horizontal, 16)
          .padding(.top, 8)
          .padding(.bottom, 32)
      }
      .background(Look.page.ignoresSafeArea())
      .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: Text(L.search))
      .autocorrectionDisabled()
      .textInputAutocapitalization(.never)
      .navigationTitle("Open Password")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button(action: onCancel) { Image(systemName: "xmark").foregroundStyle(Color.primary) }
            .accessibilityLabel(L.cancel)
        }
      }
    }
    .tint(Look.accent)
  }

  @ViewBuilder private var content: some View {
    let q = query.trimmingCharacters(in: .whitespaces)
    if matched.isEmpty && others.isEmpty {
      NoticeView(symbol: "key", title: L.empty, text: L.emptyText)
    } else if !q.isEmpty {
      let found = (matched + others).filter { $0.matches(q) }
      if found.isEmpty {
        NoticeView(symbol: "magnifyingglass", title: L.noResults, text: L.noResultsText)
      } else {
        group(L.results, found)
      }
    } else {
      if matched.isEmpty {
        // Başlık site adı değilse (sistem site vermediyse) "bulunamadı" demenin anlamı yok
        if title.contains(".") {
          Text(L.noneFor(title)).font(.subheadline).foregroundStyle(Color.secondary).padding(.horizontal, 16)
        }
      } else {
        group(title, matched)
      }
      if !others.isEmpty { group(matched.isEmpty ? L.all : L.others, others) }
    }
  }

  private func group(_ header: String, _ rows: [Row]) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(header)
        .font(.subheadline)
        .foregroundStyle(Color.secondary)
        .lineLimit(1)
        .truncationMode(.middle)
        .padding(.horizontal, 16)
        .accessibilityAddTraits(.isHeader)
      LazyVStack(spacing: 2) {
        ForEach(rows) { r in
          Button { onPick(r) } label: { CredentialCell(row: r, showsVault: showsVault) }
            .buttonStyle(CellButtonStyle())
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
  }
}

/// Satır zemini: basılıyken uygulamadaki gibi grileşir, yazının rengine dokunmaz.
struct CellButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .padding(.horizontal, 16)
      .padding(.vertical, 10)
      .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
      .background(configuration.isPressed ? Look.pressed : Look.card)
      .contentShape(Rectangle())
  }
}

struct CredentialCell: View {
  let row: Row
  let showsVault: Bool

  private var account: String {
    let user = row.item.user.isEmpty ? (row.item.passkeys.first { !$0.userName.isEmpty }?.userName ?? "") : row.item.user
    let shown = user.isEmpty ? L.noUser : user
    return showsVault && !row.snap.vaultName.isEmpty ? "\(shown) · \(row.snap.vaultName)" : shown
  }

  var body: some View {
    HStack(spacing: 12) {
      SiteIcon(item: row.item)
      VStack(alignment: .leading, spacing: 2) {
        Text(row.item.title).font(.body.weight(.semibold)).foregroundStyle(Color.primary).lineLimit(1)
        Text(account).font(.footnote).foregroundStyle(Color.secondary).lineLimit(1).truncationMode(.middle)
      }
      Spacer(minLength: 8)
      if !row.item.passkeys.isEmpty {
        Text("Passkey")
          .font(.caption.weight(.medium))
          .foregroundStyle(Color.secondary)
          .padding(.horizontal, 10)
          .padding(.vertical, 4)
          .background(Look.fill, in: Capsule())
          .fixedSize()
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// Kasada kayıtlı site ikonu, yoksa baş harf. Hiçbir şey internetten indirilmez.
struct SiteIcon: View {
  let item: OPItem

  private var image: UIImage? {
    guard let icon = item.icon, icon.hasPrefix("data:image/"), let comma = icon.firstIndex(of: ","),
          let data = Data(base64Encoded: String(icon[icon.index(after: comma)...])) else { return nil }
    return UIImage(data: data)
  }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 11, style: .continuous)
    Group {
      if let image {
        Image(uiImage: image)
          .resizable()
          .scaledToFit()
          .frame(width: 24, height: 24)
          .frame(width: 40, height: 40)
          .background(Color.white, in: shape)
          .overlay(shape.strokeBorder(Color(uiColor: .separator), lineWidth: 0.5))
      } else {
        Text(String(item.title.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(Color.primary)
          .frame(width: 40, height: 40)
          .background(Look.fill, in: shape)
      }
    }
    .accessibilityHidden(true)
  }
}

/// Boş liste / sonuç yok.
struct NoticeView: View {
  let symbol: String
  let title: String
  let text: String
  var body: some View {
    VStack(spacing: 8) {
      Image(systemName: symbol)
        .font(.system(size: 24, weight: .medium))
        .foregroundStyle(Color.secondary)
        .frame(width: 60, height: 60)
        .background(Look.fill, in: Circle())
        .padding(.bottom, 4)
        .accessibilityHidden(true)
      Text(title).font(.headline).foregroundStyle(Color.primary)
      Text(text).font(.subheadline).foregroundStyle(Color.secondary)
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
    .padding(.horizontal, 24)
    .padding(.top, 64)
  }
}

/// Tek mesaj ve tek düğmeli tam ekran.
struct MessageView: View {
  let symbol: String
  let title: String
  let text: String
  let close: () -> Void
  var body: some View {
    VStack(spacing: 0) {
      Spacer()
      NoticeView(symbol: symbol, title: title, text: text).padding(.top, -64)
      Spacer()
      Button(action: close) {
        Text(L.done)
          .font(.body.weight(.semibold))
          .foregroundStyle(Color.white)
          .frame(maxWidth: .infinity, minHeight: 50)
          .background(Look.accent, in: Capsule())
      }
      .buttonStyle(.plain)
      .padding(16)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Look.page.ignoresSafeArea())
  }
}

/// Biyometri başarısızsa: ana parola yalnızca uygulamada girilir (uzantı ana parolayı görmez).
struct MasterPasswordHintView: View {
  let close: () -> Void
  var body: some View { MessageView(symbol: "lock", title: L.useMaster, text: L.hintText, close: close) }
}

struct SetupView: View {
  let done: () -> Void
  var body: some View { MessageView(symbol: "checkmark", title: L.ready, text: L.readyText, close: done) }
}

extension Data {
  var base64URL: String {
    base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }
}
