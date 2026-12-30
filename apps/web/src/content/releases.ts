export type Release = {
  version: string;
  en: { title: string; summary: string; changes: string[] };
  tr: { title: string; summary: string; changes: string[] };
};

/* Newest first. The site takes its version from the first entry until GitHub answers (see downloads.ts). */
export const RELEASES: Release[] = [
  {
    version: "0.4.5",
    en: {
      title: "Google and other step-by-step sign-ins",
      summary: "The browser extension recognizes sign-ins that ask for the email first and the password on the next step again, Google and Yahoo included.",
      changes: [
        "Extension: the email step of Google's sign-in page is recognized again, whatever language the page is in.",
        "Extension: a \"Create account\" or \"Forgot email?\" button next to \"Next\" no longer hides a sign-in, for example on Yahoo.",
        "Extension: the icon now slides into the login field you are in, and leaves when you move on.",
        "Desktop and command line: no changes in this version.",
      ],
    },
    tr: {
      title: "Google ve diğer adım adım girişler",
      summary: "Tarayıcı eklentisi, önce e-postayı sonra şifreyi soran girişleri yeniden tanıyor; Google ve Yahoo da buna dahil.",
      changes: [
        "Eklenti: Google giriş sayfasındaki e-posta adımı, sayfanın dili ne olursa olsun yeniden tanınıyor.",
        "Eklenti: \"Sonraki\" düğmesinin yanındaki \"Hesap oluştur\" ya da \"E-postanızı mı unuttunuz?\" düğmesi artık girişin tanınmasını engellemiyor; Yahoo'da olduğu gibi.",
        "Eklenti: İkon, içinde olduğunuz giriş alanına kayarak geliyor, alandan çıkınca gidiyor.",
        "Masaüstü ve komut satırı: Bu sürümde değişiklik yok.",
      ],
    },
  },
  {
    version: "0.4.4",
    en: {
      title: "Maintenance release",
      summary: "The apps work the same as in 0.4.3. This release improves how the desktop installers are built and published.",
      changes: [
        "Desktop: the Mac installers are built on different machines, so releases no longer wait for a free one.",
        "Website: the icon in the browser tab has a white ring, so it stays visible on dark tabs.",
        "Mobile 1.2.4: no changes to the app itself.",
      ],
    },
    tr: {
      title: "Bakım sürümü",
      summary: "Uygulamalar 0.4.3 ile aynı çalışıyor. Bu sürüm, masaüstü kurulum dosyalarının hazırlanma ve yayınlanma şeklini iyileştiriyor.",
      changes: [
        "Masaüstü: Mac kurulum dosyaları artık başka makinelerde hazırlanıyor, sürümler boş makine beklemiyor.",
        "Site: Tarayıcı sekmesindeki ikon beyaz halkalı, koyu sekmelerde de görünüyor.",
        "Mobil 1.2.4: Uygulamanın kendisinde değişiklik yok.",
      ],
    },
  },
  {
    version: "0.4.3",
    en: {
      title: "A new logo",
      summary: "Open Password has a new logo on the website, in the browser extension and in the desktop and mobile apps.",
      changes: [
        "Extension: the toolbar icon and the small icon in login fields use the new logo in a white ring, so it stays visible on dark toolbars.",
        "Desktop and mobile 1.2.3: a new app icon, and the same logo inside the app as on the website.",
        "Android: with themed icons turned on, the app icon follows the colors of your phone.",
      ],
    },
    tr: {
      title: "Yeni logo",
      summary: "Open Password'ün sitede, tarayıcı eklentisinde, masaüstünde ve mobilde yeni bir logosu var.",
      changes: [
        "Eklenti: Araç çubuğundaki ikon ve giriş alanlarındaki küçük ikon, koyu zeminde de görünsün diye beyaz halkalı yeni logoyu kullanıyor.",
        "Masaüstü ve mobil 1.2.3: Yeni uygulama ikonu var; uygulamanın içinde de sitedeki logonun aynısı görünüyor.",
        "Android: Temalı ikonlar açıksa uygulama ikonu telefonunuzun renklerine uyuyor.",
      ],
    },
  },
  {
    version: "0.4.2",
    en: {
      title: "A larger window and bulk delete",
      summary: "The browser extension opens in a full tab, deletes several entries at once and shows when a new vault is still syncing.",
      changes: [
        "Extension: the vault opens in a larger window, with your vaults, the trash and the tools in a sidebar.",
        "Extension: a new vault menu shows all entries, each vault and the trash with their number of items.",
        "Extension: select several entries and move them to the trash, restore them or delete them for good together.",
        "Extension: the list always starts at the top and no longer jumps while you browse.",
        "Extension and desktop: a vault you have just connected shows that it is syncing instead of looking empty.",
        "Extension and desktop: the settings list ready-made merge suggestions, with the last use of each entry.",
        "Mobile 1.2.2: a vault you have just connected shows that it is syncing, and the settings list merge suggestions with the last use of each entry.",
      ],
    },
    tr: {
      title: "Büyük pencere ve toplu silme",
      summary: "Tarayıcı eklentisi tam sekmede açılıyor, birden fazla kaydı birlikte silebiliyor ve yeni bağlanan kasanın senkronize edildiğini gösteriyor.",
      changes: [
        "Eklenti: Kasa büyük pencerede açılabiliyor; kasalarınız, çöp kutusu ve araçlar kenar çubuğunda duruyor.",
        "Eklenti: Yeni kasa menüsü tüm kayıtları, kasalarınızı ve çöp kutusunu kayıt sayılarıyla gösteriyor.",
        "Eklenti: Birden fazla kaydı seçip birlikte çöp kutusuna taşıyabilir, geri yükleyebilir ya da kalıcı olarak silebilirsiniz.",
        "Eklenti: Liste her zaman en üstten başlıyor ve gezinirken yerinden oynamıyor.",
        "Eklenti ve masaüstü: Yeni bağladığınız kasa boş görünmek yerine senkronize edildiğini gösteriyor.",
        "Eklenti ve masaüstü: Ayarlarda, her kaydın son kullanımıyla birlikte hazır birleştirme önerileri var.",
        "Mobil 1.2.2: Yeni bağladığınız kasa senkronize edildiğini gösteriyor; ayarlarda, her kaydın son kullanımıyla birlikte birleştirme önerileri var.",
      ],
    },
  },
  {
    version: "0.4.1",
    en: {
      title: "Merge duplicate entries",
      summary: "Several entries of the same site can become one, in the browser extension, the desktop app and the mobile app.",
      changes: [
        "Entries of the same site can be merged even when they have no email or username, passkeys included.",
        "Several copies of the same entry are found and merged together. The merged entries go to the trash, so you can still restore them.",
        "If passkeys belong to different accounts, the app warns you before merging.",
        "Mobile 1.2.1: the QR scan screen now opens while you set up the app, and it leads to the system settings if camera access is off.",
        "Mobile 1.2.1: the password suggestion screen on iPhone has a clearer list, dark mode, site icons and search over all entries.",
      ],
    },
    tr: {
      title: "Yinelenen kayıtları birleştirme",
      summary: "Aynı siteye ait birden fazla kayıt tarayıcı eklentisinde, masaüstünde ve mobilde tek kayıtta birleştirilebiliyor.",
      changes: [
        "Aynı siteye ait kayıtlar, e-postası ya da kullanıcı adı olmasa da birleştirilebiliyor; geçiş anahtarları da buna dahil.",
        "Aynı kaydın birden fazla kopyası bulunup birlikte birleştiriliyor. Birleştirilen kayıtlar çöp kutusuna gidiyor, oradan geri alabilirsiniz.",
        "Geçiş anahtarları farklı hesaplara aitse uygulama birleştirmeden önce uyarıyor.",
        "Mobil 1.2.1: QR okutma ekranı kurulum sırasında da açılıyor; kamera izni kapalıysa sizi sistem ayarlarına götürüyor.",
        "Mobil 1.2.1: iPhone'daki şifre önerme ekranında daha okunaklı bir liste, koyu tema, site simgeleri ve tüm kayıtlarda arama var.",
      ],
    },
  },
  {
    version: "0.4.0",
    en: {
      title: "A new autofill engine",
      summary: "The browser extension recognizes far more sign-in forms, opens from an icon inside the field, and asks to save only after a sign-in looks successful.",
      changes: [
        "An Open Password icon in sign-in fields opens your accounts, unlocks the vault, adds a new entry or generates a password.",
        "Sign-in, sign-up, password change, password reset, two-factor and multi-step forms are told apart, also in dialogs, web components and pages that load without a refresh.",
        "The save card appears only after a sign-in looks successful. A password that is already saved is not asked about again.",
        "Filling no longer submits the form by default, also if you never changed this setting. You can turn it back on in the settings.",
        "Sites that imitate a domain in your vault show a warning, and forms embedded from another site are never filled.",
        "Each login can match by domain, host, origin, address prefix or exact address.",
        "Long account lists scroll inside the card, so the save button stays in reach.",
      ],
    },
    tr: {
      title: "Yeni otomatik doldurma motoru",
      summary: "Tarayıcı eklentisi çok daha fazla giriş formunu tanıyor, alanın içindeki simgeden açılıyor ve kaydetmeyi ancak giriş başarılı görünürse soruyor.",
      changes: [
        "Giriş alanlarındaki Open Password simgesi hesaplarınızı açıyor, kasanın kilidini açıyor, yeni kayıt ekliyor ya da şifre üretiyor.",
        "Giriş, kayıt, şifre değiştirme, şifre sıfırlama, iki adımlı doğrulama ve çok adımlı formlar ayırt ediliyor; açılır pencerelerde, web bileşenlerinde ve yenilenmeden değişen sayfalarda da.",
        "Kaydetme kartı yalnızca giriş başarılı göründüğünde çıkıyor. Zaten kayıtlı bir şifre yeniden sorulmuyor.",
        "Doldurma artık varsayılan olarak formu göndermiyor; bu ayarı hiç değiştirmediyseniz sizin için de geçerli. Ayarlardan yeniden açabilirsiniz.",
        "Kasanızdaki bir alan adını taklit eden siteler uyarı gösteriyor; başka bir siteden gömülen formlar hiç doldurulmuyor.",
        "Her giriş alan adı, sunucu, kaynak, adres başlangıcı ya da tam adresle eşleşebiliyor.",
        "Uzun hesap listeleri kartın içinde kayıyor, kaydet düğmesi hep ulaşılabilir kalıyor.",
      ],
    },
  },
  {
    version: "0.3.6",
    en: {
      title: "More accurate autofill",
      summary: "The extension follows the form you are using when it fills and saves. This release includes the changes made in 0.3.5.",
      changes: [
        "The active form decides where to fill and which login to save. A search or newsletter form leaves other forms alone.",
        "On password changes, the generator targets the new password fields, and the save prompt waits for matching confirmation fields.",
        "Two-factor codes are offered only where the labels and the form fit, and unrelated short fields are skipped.",
        "Saving a password no longer brings back a sign-in suggestion over the completed form.",
      ],
    },
    tr: {
      title: "Daha isabetli otomatik doldurma",
      summary: "Eklenti doldururken ve kaydederken kullandığınız formu izliyor. Bu sürüm 0.3.5'teki değişiklikleri de içeriyor.",
      changes: [
        "Nerenin doldurulacağını ve hangi girişin kaydedileceğini etkin form belirliyor. Arama ya da bülten formu diğer formlara karışmıyor.",
        "Şifre değiştirirken üretici yeni şifre alanlarını hedefliyor; kaydetme önerisi onay alanı eşleşene kadar bekliyor.",
        "İki adımlı doğrulama kodu yalnızca etiketler ve form uygunsa öneriliyor; ilgisiz kısa alanlar atlanıyor.",
        "Şifre kaydedildikten sonra tamamlanan formun üzerinde yeniden giriş önerisi çıkmıyor.",
      ],
    },
  },
  {
    version: "0.3.4",
    en: {
      title: "Clearer account choice when saving",
      summary: "The extension's \"which account?\" list shows each account once, and rows that would look alike say when they were last changed.",
      changes: [
        "When a new password or passkey is saved, each account is listed once, even if its vault was open twice or an import was done twice.",
        "Two accounts that would look the same in the list show the date each was last changed.",
        "Entries without a username show the first letter of their title or site instead of a stray bracket.",
      ],
    },
    tr: {
      title: "Kaydederken daha net hesap seçimi",
      summary: "Eklentinin \"hangi hesap?\" listesi her hesabı bir kez gösteriyor; birbirine benzeyen satırlar son değiştirildikleri tarihi yazıyor.",
      changes: [
        "Yeni bir şifre ya da passkey kaydedilirken, kasa iki kez açık olsa ya da içe aktarma iki kez yapılmış olsa bile her hesap bir kez listeleniyor.",
        "Listede aynı görünecek iki hesap, son değiştirildikleri tarihi gösteriyor.",
        "Kullanıcı adı olmayan kayıtların avatarında başıboş bir parantez yerine başlığın ya da sitenin ilk harfi görünüyor.",
      ],
    },
  },
  {
    version: "0.3.3",
    en: {
      title: "Argon2id on every platform",
      summary: "The desktop app and command line get 0.3.2's stronger key derivation, and all three apps share one version again.",
      changes: [
        "0.3.2's desktop release was never published because its macOS builds did not get a runner; 0.3.3 ships the same changes to Windows, macOS and Linux.",
        "New vaults derive their key with Argon2id (64 MB, three passes); vaults from earlier versions keep opening and move to Argon2id when you change the master password.",
        "The desktop app, browser extension and command line are all on 0.3.3. Use mobile 1.2.0 or later with vaults created on 0.3.2 or later.",
      ],
    },
    tr: {
      title: "Argon2id her platformda",
      summary: "Masaüstü uygulaması ve komut satırı 0.3.2'deki güçlü anahtar türetmeyi alıyor; üç uygulama yeniden aynı sürümde.",
      changes: [
        "0.3.2'nin masaüstü sürümü, macOS derlemeleri makine bulamadığı için yayınlanamadı; 0.3.3 aynı değişiklikleri Windows, macOS ve Linux'a getiriyor.",
        "Yeni kasalar anahtarı Argon2id ile (64 MB, üç geçiş) türetiyor; eski kasalar açılmaya devam ediyor ve ana parolayı değiştirdiğinizde Argon2id'ye geçiyor.",
        "Masaüstü uygulaması, tarayıcı eklentisi ve komut satırı 0.3.3'te. 0.3.2 ve sonrasında oluşturulan kasalar için mobilde 1.2.0 veya sonrasını kullanın.",
      ],
    },
  },
  {
    version: "0.3.2",
    en: {
      title: "Stronger key derivation",
      summary: "New vaults derive their key with Argon2id, and the site explains what your storage can and cannot see.",
      changes: [
        "New vaults use Argon2id with 64 MB of memory and three passes instead of PBKDF2, so every guess at a master password costs memory as well as time.",
        "Vaults from earlier versions keep opening with PBKDF2 and move to Argon2id when you change the master password.",
        "Key derivation settings read from storage are checked against limits, so a tampered file cannot weaken the key or stall unlocking.",
        "A new Security page lists what WebDAV, GitHub or other storage can see, what it cannot, and what happens if it leaks.",
        "Update every device: a vault created or re-keyed with 0.3.2 does not open in earlier versions.",
      ],
    },
    tr: {
      title: "Daha güçlü anahtar türetme",
      summary: "Yeni kasalar anahtarı Argon2id ile türetiyor; site de depolamanın neyi görüp neyi göremediğini anlatıyor.",
      changes: [
        "Yeni kasalar PBKDF2 yerine 64 MB bellek ve üç geçişli Argon2id kullanıyor; ana parolaya yönelik her tahmin artık zamanın yanında bellek de harcıyor.",
        "Eski sürümlerle oluşturulan kasalar PBKDF2 ile açılmaya devam ediyor ve ana parolayı değiştirdiğinizde Argon2id'ye geçiyor.",
        "Depolamadan okunan anahtar türetme ayarları sınırlarla denetleniyor; kurcalanmış bir dosya anahtarı zayıflatamıyor ya da kilit açmayı kilitleyemiyor.",
        "Yeni Güvenlik sayfası WebDAV, GitHub ya da başka bir depolamanın neyi görebildiğini, neyi göremediğini ve sızarsa ne olacağını anlatıyor.",
        "Tüm cihazlarınızı güncelleyin: 0.3.2 ile oluşturulan ya da şifresi değiştirilen bir kasa eski sürümlerde açılmaz.",
      ],
    },
  },
  {
    version: "0.3.1",
    en: {
      title: "Smarter autofill",
      summary: "Logins stay on their own site, saving asks which account, and duplicates can be merged.",
      changes: [
        "A login saved on a.example.com is offered only there and on its www. address. Whole-domain matching is a setting, or a choice per entry.",
        "Saving a passkey or password lists your existing accounts for the site, with the matching one pre-selected, so passkeys no longer create duplicates.",
        "The Security tab finds duplicate logins and merges them after you confirm, keeping every password, 2FA code, passkey and note.",
        "The extension icon shows how many saved logins match the current tab, and nothing while the vault is locked.",
      ],
    },
    tr: {
      title: "Daha akıllı otomatik doldurma",
      summary: "Girişler kendi sitesinde kalıyor, kaydederken hesap soruluyor ve yinelenen kayıtlar birleştirilebiliyor.",
      changes: [
        "a.example.com'da kaydedilen giriş yalnızca orada ve www. adresinde öneriliyor. Tüm alan adında eşleştirme bir ayar ya da kayıt başına bir seçenek.",
        "Passkey ya da şifre kaydederken sitedeki mevcut hesaplarınız listeleniyor ve eşleşen önceden seçili geliyor; passkey'ler artık yinelenen kayıt açmıyor.",
        "Güvenlik sekmesi yinelenen girişleri buluyor ve onayınızla birleştiriyor; her şifre, 2FA kodu, passkey ve not korunuyor.",
        "Eklenti simgesi, açık sekmeyle eşleşen kayıtlı giriş sayısını gösteriyor; kasa kilitliyken hiçbir şey göstermiyor.",
      ],
    },
  },
  {
    version: "0.3.0",
    en: {
      title: "A new look for the extension",
      summary: "The browser extension is redesigned to match the website, with a guided setup.",
      changes: [
        "The popup, settings and in-page autofill, 2FA and passkey cards share the website's type, colors and layout. The fonts ship inside the extension.",
        "Creating or connecting a vault is a short step-by-step flow: where the vault lives, new or existing, then your master password.",
        "In the Chrome Web Store the extension is now called “Open Password: Free Open-Source Password Manager”, in every supported language.",
      ],
    },
    tr: {
      title: "Eklentiye yeni görünüm",
      summary: "Tarayıcı eklentisi sitenin tasarımına göre yenilendi ve adım adım kurulum geldi.",
      changes: [
        "Açılır pencere, ayarlar ve sayfa içindeki otomatik doldurma, 2FA ve geçiş anahtarı kartları sitenin yazı tipini, renklerini ve düzenini kullanıyor. Yazı tipleri eklentinin içinde geliyor.",
        "Kasa oluşturmak ya da bağlamak artık kısa bir adım adım akış: kasanın nerede duracağı, yeni ya da mevcut kasa, sonra ana parola.",
        "Chrome Web Store'da eklentinin adı artık “Open Password: Ücretsiz Açık Kaynak Şifre Yöneticisi” ve desteklenen her dilde çevrili.",
      ],
    },
  },
  {
    version: "0.2.9",
    en: {
      title: "Security release",
      summary: "Fixes from an end-to-end security review: a locked-down sync server, signed updates and stricter site matching.",
      changes: [
        "The desktop sync server always requires a pairing key and answers only the extension and the app. If your extension syncs with the desktop app, enter the pairing key from Settings or reconnect with a link code.",
        "Desktop updates are installed only when the release signature and the installer's checksum match.",
        "Autofill uses the full Public Suffix List, so different sites under suffixes like com.sg or shared hosts like web.app are never mixed up.",
      ],
    },
    tr: {
      title: "Güvenlik sürümü",
      summary: "Uçtan uca güvenlik incelemesinden düzeltmeler: kilitli eşitleme sunucusu, imzalı güncellemeler ve daha sıkı site eşleştirme.",
      changes: [
        "Masaüstü eşitleme sunucusu artık her zaman eşleştirme anahtarı ister ve yalnızca eklentiye ve uygulamaya cevap verir. Eklentin masaüstüyle eşitleniyorsa Ayarlar'daki anahtarı gir ya da bağlantı koduyla yeniden bağlan.",
        "Masaüstü güncellemeleri yalnızca sürüm imzası ve kurulum dosyasının özeti tuttuğunda kurulur.",
        "Otomatik doldurma tam Public Suffix List'i kullanır; com.sg gibi uzantılar ya da web.app gibi paylaşımlı barındırmalar altındaki farklı siteler artık karışmaz.",
      ],
    },
  },
  {
    version: "0.2.8",
    en: {
      title: "Every icon, still private",
      summary: "Each saved site now gets its real icon, fetched once and kept encrypted.",
      changes: [
        "The desktop app downloads a missing icon once, straight from the site: HTTPS only, no cookies, no referrer, never local addresses.",
        "Icons are kept encrypted in the vault, so your other devices never ask the site again.",
        "The extension shows saved icons instead of a grey globe. Turn downloads off in Settings.",
      ],
    },
    tr: {
      title: "Her ikon, yine gizli",
      summary: "Kayıtlı her site artık gerçek ikonunu alıyor; bir kez indirilip şifreli saklanıyor.",
      changes: [
        "Masaüstü uygulaması eksik ikonu doğrudan siteden bir kez indirir: yalnızca HTTPS, çerez yok, referrer yok, yerel adreslere asla.",
        "İkonlar kasada şifreli durur; diğer cihazların siteye bir daha sorması gerekmez.",
        "Eklenti gri küre yerine kayıtlı ikonları gösterir. İndirmeyi Ayarlar'dan kapatabilirsin.",
      ],
    },
  },
  {
    version: "0.2.7",
    en: {
      title: "Icons, privately",
      summary: "Site icons everywhere, and desktop updates that install themselves.",
      changes: [
        "Desktop and phone show site icons without contacting the site: the icon the extension saves from Chrome's favicon cache, or a built-in logo for popular sites.",
        "On Windows, updates install in place: a ring shows the download, then the app restarts on the new version.",
        "The update banner can start the update itself.",
      ],
    },
    tr: {
      title: "İkonlar, gizlilikle",
      summary: "Her yerde site ikonları ve kendi kendine kurulan masaüstü güncellemeleri.",
      changes: [
        "Masaüstü ve telefon, siteye istek atmadan site ikonlarını gösterir: eklentinin Chrome'un favicon önbelleğinden kaydettiği ikon ya da popüler siteler için yerleşik logo.",
        "Windows'ta güncellemeler yerinde kurulur: indirme bir halkayla görünür, sonra uygulama yeni sürümle yeniden açılır.",
        "Güncelleme banner'ı güncellemeyi doğrudan başlatabilir.",
      ],
    },
  },
  {
    version: "0.2.6",
    en: {
      title: "Link codes, easier to find",
      summary: "The device link code now shows up where you look for it.",
      changes: [
        "Desktop: Settings → Link a new device now appears in the app (it was missing in 0.2.5).",
        "Extension: the link card moved to Settings → Storage, under your vaults.",
      ],
    },
    tr: {
      title: "Bağlantı kodu artık kolay bulunuyor",
      summary: "Cihaz bağlantı kodu artık aradığın yerde.",
      changes: [
        "Masaüstü: Ayarlar → Yeni cihaz bağla artık uygulamada görünüyor (0.2.5'te eksikti).",
        "Eklenti: bağlantı kartı Ayarlar → Depolama sekmesine, kasalarının altına taşındı.",
      ],
    },
  },
  {
    version: "0.2.5",
    en: {
      title: "One token, every device",
      summary: "Set up another device with your synced vault without creating a new access token.",
      changes: [
        "Settings → Link a new device shows a code (and a QR code) for your other device.",
        "The code is encrypted with your master password, so it is useless without it.",
        "GitHub OAuth tokens are accepted as well as personal access tokens.",
      ],
    },
    tr: {
      title: "Tek token, tüm cihazlar",
      summary: "Yeni erişim token'ı oluşturmadan başka bir cihazı eşitlenen kasana bağla.",
      changes: [
        "Ayarlar → Yeni cihaz bağla, diğer cihazın için bir kod (ve QR kodu) gösterir.",
        "Kod ana parolanla şifrelenir; parola olmadan işe yaramaz.",
        "Kişisel erişim token'larının yanında GitHub OAuth token'ları da kabul edilir.",
      ],
    },
  },
  {
    version: "0.2.4",
    en: {
      title: "More ways to bring your passkeys",
      summary: "Passkey migration is expanding across Open Password apps. Availability may differ by platform.",
      changes: [
        "Import passkeys from Bitwarden, Proton Pass, KeePassXC and CXF exports.",
        "The import flow also brings passwords, cards and identities into the same vault.",
        "New migration guidance explains the supported passkey export formats.",
      ],
    },
    tr: {
      title: "Passkey'lerini taşımanın yeni yolları",
      summary: "Passkey taşıma seçenekleri Open Password uygulamalarında genişliyor. Erişim durumu platforma göre değişebilir.",
      changes: [
        "Bitwarden, Proton Pass, KeePassXC ve CXF dışa aktarımlarından passkey içe aktarımı.",
        "Aynı akışla şifre, kart ve kimlik bilgilerini kasaya taşıma.",
        "Desteklenen passkey aktarım biçimleri için yeni geçiş rehberi.",
      ],
    },
  },
  {
    version: "0.2.3",
    en: {
      title: "A clearer path into Open Password",
      summary: "Import more of your data and find the right app for each device.",
      changes: [
        "Import passwords, passkeys, payment cards and identities from supported exports.",
        "A new downloads page brings desktop installers, the browser extension and CLI together.",
        "Migration guides and navigation make it easier to find setup instructions.",
      ],
    },
    tr: {
      title: "Open Password'a geçiş kolaylaştı",
      summary: "Daha fazla verini taşı, cihazına uygun uygulamayı bul.",
      changes: [
        "Desteklenen dışa aktarımlardan şifre, passkey, ödeme kartı ve kimlik içe aktarımı.",
        "Masaüstü yükleyicilerini, tarayıcı eklentisini ve CLI'ı birleştiren yeni indirme sayfası.",
        "Kurulum adımlarını bulmayı kolaylaştıran geçiş rehberleri ve yenilenen gezinme.",
      ],
    },
  },
  {
    version: "0.2.2",
    en: {
      title: "Desktop downloads restored",
      summary: "A release packaging fix restores installer files in GitHub Releases.",
      changes: ["Windows, macOS and Linux installers are attached to the release again.", "Desktop update checks now point to the working release files."],
    },
    tr: {
      title: "Masaüstü indirmeleri geri geldi",
      summary: "Paketleme düzeltmesi GitHub Releases'deki yükleyici dosyalarını geri getirdi.",
      changes: ["Windows, macOS ve Linux yükleyicileri yeniden sürüme eklendi.", "Masaüstü güncelleme denetimi çalışan sürüm dosyalarına yönleniyor."],
    },
  },
  {
    version: "0.2.1",
    en: {
      title: "A simpler desktop vault",
      summary: "Vault switching and settings are easier to use.",
      changes: ["Switch between desktop vaults with fewer steps.", "Desktop settings were simplified.", "The website now shows the project's GitHub stars."],
    },
    tr: {
      title: "Daha sade masaüstü kasası",
      summary: "Kasa değiştirme ve ayarlar kolaylaştı.",
      changes: ["Masaüstünde kasalar arasında daha az adımla geçiş.", "Masaüstü ayarlarının sadeleştirilmesi.", "Web sitesinde projenin GitHub yıldızlarının gösterilmesi."],
    },
  },
];
