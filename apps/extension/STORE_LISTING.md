# Chrome Web Mağazası başvurusu — Open Password 0.2.0

Yüklenecek paket: `apps/extension/open-password-0.2.0.zip` (manifest sürümü 0.2.0).
Mağaza panelindeki her sekme için aşağıdakileri sırayla yapıştır.

---

## 1. Paket

- **Yeni paket yükle** → `open-password-0.2.0.zip`
- Sürüm 0.1.0'dan 0.2.0'a yükseltildi; mağaza aynı sürümü ikinci kez kabul etmiyor.

---

## 2. Mağaza girişi

**Kategori:** Verimlilik (Productivity) → Araçlar (Tools)
**Dil:** İngilizce (varsayılan). Eklenti 52 dili kendi içinde destekliyor.

### Başlık
Open Password

### Kısa açıklama (en çok 132 karakter)
Client-side, zero-knowledge password manager with GitHub sync, multiple vaults, passkeys and 2FA codes.

### Ayrıntılı açıklama
Open Password is a zero-knowledge password manager that runs entirely in your browser. Everything is encrypted on your device before it is stored or synced; nobody else, including us, can read your vault.

What you can do
• Save and fill logins with an inline card on sign-in pages
• Generate strong passwords on sign-up forms
• Store and fill two-factor (TOTP) codes, including from a QR code on the page
• Save and use passkeys (WebAuthn) from your vault
• Keep several vaults side by side, for example a personal vault and a shared team vault, and fill from all unlocked vaults
• Group entries by site, mark favorites, tag them and check password health (weak, reused, missing 2FA)
• Import from Proton Pass, Bitwarden, Chrome / Edge; export to CSV or JSON

Where your data lives
You choose the storage for each vault: this browser only, a private GitHub repository, GitLab, a WebDAV server (Nextcloud, Synology…) or the Open Password desktop app. Only encrypted files are written there.

Security
• Keys are derived from your master password with Argon2id (64 MB of memory); data is encrypted with AES-GCM
• Your master password never leaves your device and cannot be recovered
• Autofill works only on HTTPS pages and only for entries that match the site
• Auto-lock and automatic clipboard clearing

Available in 52 languages.

### Grafik öğeler (panelde senin yüklemen gerekiyor)
- Simge 128×128: `apps/extension/public/icons/icon-128.png`
- En az 1 ekran görüntüsü, 1280×800 veya 640×400 (popup kasa listesi, kaydetme kartı ve ayarlar iyi seçenekler)
- İsteğe bağlı küçük tanıtım görseli 440×280

---

## 3. Gizlilik

### Tek amaç açıklaması
Open Password stores the user's passwords, passkeys and 2FA codes in an encrypted vault and fills them into sign-in forms on websites.

### İzin gerekçeleri

**storage**
Stores the encrypted vault cache, the encrypted storage configuration and user preferences locally. Only encrypted data is written.

**activeTab**
Reads the address of the current tab when the user opens the popup, so matching logins can be suggested and filled, and lets the user scan a QR code shown on the page.

**scripting**
Injects the autofill and QR selection scripts into the current tab when the user asks to fill a login or pick a 2FA QR code.

**alarms**
Locks the vault automatically after the inactivity period set by the user and runs periodic background sync of the encrypted vault.

**clipboardWrite**
Copies a password, username or 2FA code when the user clicks a copy button, and clears it again after the timeout the user chose.

**favicon**
Shows site icons next to entries from the browser's own favicon cache, without contacting any third-party service.

**Host izinleri (api.github.com, gitlab.com)**
Reads and writes the user's own encrypted vault files in the private GitHub repository or GitLab project the user connected as storage.

**İsteğe bağlı host izinleri (https://*/*, localhost)**
Requested only when the user connects a self-hosted storage (GitLab, WebDAV server or the local desktop app) at an address the user enters.

**İçerik betikleri (https://*/*)**
Detects sign-in, sign-up and 2FA fields on pages the user visits to offer the inline fill, save and password suggestion cards, and handles passkey (WebAuthn) requests from the page. Page content is never sent anywhere.

### Uzaktan kod
**Hayır, uzaktan kod kullanmıyorum.** Tüm JavaScript paketin içinde; dışarıdan kod yüklenmiyor veya çalıştırılmıyor.

### Veri kullanımı
İşaretlenecek kutular:
- ☑ **Kimlik doğrulama bilgileri** (şifreler, passkey'ler, 2FA kodları)
- ☑ **Web sitesi içeriği**: yalnızca kayıtların hangi sitelere ait olduğunu bilmek için site adresleri

Açıklama:
This data is encrypted on the user's device and stored only in the storage the user chooses (this browser, their own GitHub / GitLab repository, their WebDAV server or the local desktop app). The developer has no server and never receives or can read this data.

Üç beyanın üçünü de işaretle:
- ☑ Kullanıcı verilerini onaylanmış kullanım alanları dışında üçüncü taraflara satmıyorum veya aktarmıyorum
- ☑ Kullanıcı verilerini öğenin tek amacıyla ilgisi olmayan amaçlarla kullanmıyorum veya aktarmıyorum
- ☑ Kullanıcı verilerini kredi itibarını belirlemek veya borç vermek amacıyla kullanmıyorum veya aktarmıyorum

### Gizlilik politikası URL'si
Şifre yöneticisi olduğu için zorunlu. Aşağıdaki metni herkese açık bir sayfada yayınla ve linkini gir: https://www.open-password.com/privacy (sitedeki metin `apps/web/content/privacy.md`).

> **Open Password Privacy Policy**
>
> Open Password does not collect, transmit or sell any personal data to its developer. There is no developer-operated server.
>
> All vault data (passwords, usernames, notes, passkeys, 2FA secrets) is encrypted on your device with a key derived from your master password before it is stored. Encrypted data is written only to the storage you choose: this browser's local storage, your own GitHub repository, your own GitLab project, your own WebDAV server, or the Open Password desktop app on your computer. Your master password and encryption keys never leave your device.
>
> The extension reads the address and form fields of the pages you visit only on your device, to offer autofill and to save logins you submit. Site icons are taken from the browser's own favicon cache; no third-party icon service is contacted.
>
> You can delete all local data at any time from Settings → Device → Reset this device, and empty a vault's storage from Settings → Device → Empty vault.
>
> Contact: [e-posta adresin]

---

## 4. Dağıtım

- **Ödeme:** Ücretsiz
- **Görünürlük:** Herkese açık (önce kendin denemek istersen "Liste dışı")
- **Bölgeler:** Tüm bölgeler

---

## 5. Gönder

Tüm sekmeler yeşil olunca sağ üstteki **İncelemeye gönder**. İçerik betikleri tüm sitelerde çalıştığı için inceleme birkaç gün sürebilir.
