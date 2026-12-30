/**
 * The words forms use, in the languages of the web. Everything here is matched locally against
 * attributes, labels and button texts that went through normalize().
 */

export { normalize } from '../shared/text';

/** Scripts written without spaces between words: a word boundary would never match there. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

function split(words: string): { spaced: string; unspaced: string } {
  const all = words.trim().split(/\s*\|\s*/);
  return { spaced: all.filter((w) => !UNSPACED.test(w)).join('|'), unspaced: all.filter((w) => UNSPACED.test(w)).join('|') };
}

/** Whole words separated by "|" (each may be a small regex without capture groups or nested "|"). */
function words(list: string): RegExp {
  const { spaced, unspaced } = split(list);
  const parts = [`(?<![\\p{L}\\p{N}])(?:${spaced})(?![\\p{L}\\p{N}])`, ...(unspaced ? [unspaced] : [])];
  return new RegExp(parts.join('|'), 'u');
}

/** The whole text is one of the words. */
function whole(list: string): RegExp {
  return new RegExp(`^(?:${list.trim().replace(/\s*\|\s*/g, '|')})$`, 'u');
}

// --- What a field holds -----------------------------------------------------

export const USERNAME = words(`
  user ?name | user ?id | user | login | login ?id | login ?name | uid | account | account ?name | account ?id | identifier | screen ?name | member ?id | customer ?id
  | kullanıcı | kullanici | kullanıcı ?ad[ıi] | kullanici ?ad[ıi] | üye ?ad[ıi] | hesap ad[ıi]
  | benutzer | benutzername | benutzerkennung | anmeldename | nutzername | identifiant | nom d'?[ ’]?utilisateur | utilisateur
  | usuario | nombre de usuario | usuário | nome de usuário | utilizador | nome utente | utente | gebruikersnaam | gebruiker
  | użytkownik | nazwa użytkownika | логин | имя пользователя | пользователь | логін | ім['’ ]?я користувача | потребителско име
  | användarnamn | brugernavn | brukernavn | käyttäjätunnus | käyttäjänimi | uživatel | uživatelské jméno | používateľské meno
  | utilizator | nume de utilizator | felhasználónév | felhasználó | korisničko ime | uporabniško ime | kasutajanimi | lietotājvārds | naudotojo vardas
  | όνομα χρήστη | اسم المستخدم | שם משתמש | نام کاربری | उपयोगकर्ता नाम | यूज़रनेम | nama pengguna | tên đăng nhập | tên người dùng
  | ユーザー名 | ユーザーid | ログインid | アカウント名 | 用户名 | 用戶名 | 使用者名稱 | 帐号 | 账号 | 帳號 | 아이디 | 사용자 ?이름 | ชื่อผู้ใช้`);

export const EMAIL = words(`
  e ?mail | mail | e ?mail ?address | e ?mail ?adresse | e ?posta | eposta adresi | correo | correo electrónico | courriel | adresse électronique | poczta
  | электронная почта | эл почта | почта | електронна пошта | пошта | имейл | epost | sähköposti | el paštas | e ?pasts | ηλεκτρονικό ταχυδρομείο
  | البريد الإلكتروني | البريد | דואר אלקטרוני | אימייל | ایمیل | ईमेल
  | メール | 邮箱 | 郵箱 | 电子邮件 | 電子郵件 | 이메일 | อีเมล`);

export const PHONE = words(`
  phone | phone ?number | mobile | mobile ?number | cell ?phone | tel | telephone | msisdn | telefon | telefon numaras[ıi] | cep | cep telefonu | gsm | handy | handynummer | telefonnummer
  | téléphone | portable | teléfono | móvil | celular | telefone | telemóvel | cellulare | telefono | telefoon | mobiel | телефон | puhelin | puhelinnumero | telefonszám
  | τηλέφωνο | κινητό | هاتف | جوال | טלפון | نייד | تلفن | موبایل | फ़ोन | मोबाइल | nomor telepon | số điện thoại
  | 電話 | 携帯 | 电话 | 手机 | 手機 | 전화 | 휴대폰 | โทรศัพท์`);

export const PASSWORD = words(`
  password | passwd | pwd | pass | passcode | passphrase | şifre | sifre | şifreniz | parola | passwort | kennwort | mot de passe | mdp | contraseña | clave | senha | palavra passe
  | wachtwoord | hasło | пароль | парола | lösenord | adgangskode | passord | salasana | heslo | parolă | jelszó | lozinka | geslo | parool | parole | slaptažodis
  | κωδικός πρόσβασης | كلمة المرور | كلمة السر | סיסמה | סיסמא | رمز عبور | گذرواژه | पासवर्ड | kata sandi | mật khẩu | nenosiri
  | パスワード | 密码 | 密碼 | 비밀번호 | รหัสผ่าน`);

/** Marks a password field as one being chosen. "register"-like names count too. */
export const NEW = words(`
  new | confirm | confirmation | repeat | retype | again | register | registration | signup | create | newpass | newpassword | confirmpass | confirmpassword | passwordconfirm | password ?2
  | yeni | tekrar | tekrarı | kayit | kayıt | onay | neues | neu | wiederholen | bestätigen | nouveau | nouvelle | confirmer | confirmez | répéter
  | nueva | nuevo | confirmar | confirma | confirme | repetir | repite | nova | novo | nuova | conferma | ripeti | nieuw | nieuwe | bevestig | herhaal
  | nowe | nowy | potwierdź | powtórz | новый | подтвердите | подтверждение | повторите | повтор | новий | підтвердьте | підтвердження | повторіть | ново | потвърдете
  | nytt | nya | ny | bekräfta | upprepa | bekræft | bekreft | gentag | gjenta | uusi | vahvista | nové | potvrďte | zopakujte | nou | nouă | confirmați | új | megerősítés
  | νέος | επιβεβαίωση | جديدة | تأكيد | חדשה | אימות סיסמה | جدید | تکرار | नया | पुष्टि | baru | konfirmasi | ulangi | mới | xác nhận | nhập lại
  | 新しい | 新規 | 確認 | 再入力 | 新密码 | 新密碼 | 确认 | 確認 | 重复 | 새 | 확인 | ใหม่ | ยืนยัน`);

export const OLD = words(`
  old | current | existing | oldpass | oldpassword | currentpass | currentpassword | eski | mevcut | aktuell | aktuelles | altes | actuel | ancien | actual | anterior | atual | attuale | vecchia
  | huidig | huidige | obecne | stare | текущий | старый | поточний | nuvarande | nuværende | nåværende | nykyinen | současné | stávající | súčasné | actuală | jelenlegi | τρέχων | الحالية | נוכחית | فعلی | वर्तमान | saat ini | hiện tại
  | 現在の | 当前 | 目前 | 原密码 | 旧密码 | 현재 | 기존 | ปัจจุบัน`);

export const CONFIRM = words(`
  confirm | confirmation | repeat | retype | again | confirmpass | confirmpassword | passwordconfirm | password ?2 | verify password | re ?enter password | tekrar | tekrarı | onay
  | wiederholen | bestätigen | confirmer | confirmez | répéter | confirmar | confirma | confirme | repetir | repite | conferma | ripeti | bevestig | herhaal | potwierdź | powtórz
  | подтвердите | подтверждение | повторите | повтор | підтвердьте | підтвердження | повторіть | потвърдете | bekräfta | upprepa | bekræft | bekreft | gentag | gjenta | vahvista
  | potvrďte | zopakujte | confirmați | megerősítés | επιβεβαίωση | تأكيد | אימות סיסמה | تکرار | पुष्टि | konfirmasi | ulangi | xác nhận | nhập lại
  | 確認 | 再入力 | 确认 | 重复 | 확인 | ยืนยัน`);

export const PIN = words('pin | pin ?code | pin ?kodu | пин | пин код');

/** Codes and secrets that are none of a login's business. */
export const NON_CREDENTIAL = /captcha|coupon|promo|kupon|indirim|discount|referral|davet|gift card|posta kod|postal|zip ?code|cvv|cvc|card (?:number|code|security)|kart (?:numara|güvenlik)|recovery|backup code|kurtarma|yedek kod|api ?key|api ?token|access ?token|secret ?key|private ?key|passphrase|gutschein|bon de réduction|cupón|cupom|промокод|クーポン|优惠码|優惠碼|쿠폰/u;
export const OTP = /(?:^|[^a-z])(?:totp|otp|2fa|mfa)(?:$|[^a-z])|(?:totp|otp|2fa|mfa)code|one ?time (?:code|password|passcode)|(?:two|2) (?:factor|step)|authenticator|(?:auth|authentication|verification|login|security) ?code|(?:doğrulama|dogrulama|tek kullanımlık|güvenlik) (?:kod|şifre)|iki (?:adımlı|aşamalı)|bestätigungscode|sicherheitscode|einmal(?:code|passwort)|zwei faktor|code de (?:vérification|sécurité)|code à usage unique|código de (?:verificación|verificação|seguridad|segurança)|codice di (?:verifica|sicurezza)|verificatiecode|beveiligingscode|kod (?:weryfikacyjny|jednorazowy)|код подтверждения|одноразовый (?:код|пароль)|код підтвердження|verifieringskod|engangskode|vahvistuskoodi|ověřovací kód|رمز التحقق|קוד אימות|کد تایید|सत्यापन कोड|kode verifikasi|mã xác (?:minh|thực)|認証コード|確認コード|ワンタイム|验证码|驗證碼|动态码|인증 ?번호|인증 ?코드|รหัสยืนยัน/u;
export const OTP_SETTING = /\b(?:label|secret|seed|uri|issuer|device name|authenticator name|otp name|totp name)\b/;
/** Sent by SMS or e-mail: the vault cannot know such a code. */
export const DELIVERY_CODE = /\b(?:sms|e ?mail|e ?posta|phone|telefon) (?:verification |doğrulama )?(?:otp|code|kod)|(?:sent|gönderilen) (?:to |by |via )?(?:your )?(?:e ?mail|phone|sms)/;
/** Names of bot traps: people never see these fields, so nothing may be written to them. */
export const HONEYPOT = /honey ?pot|\bhp (?:field|name|email|input)\b|bot ?trap|leave (?:this )?(?:field )?(?:blank|empty)|do not fill|don'?t fill|if you are (?:a )?human|boş bırak|nicht ausfüllen|ne pas remplir|no rellenar/;

// --- What a button or a form is for -------------------------------------------

const LOGIN_WORDS = `
  log ?in | sign ?in | log ?on | sign ?on | log me in | giriş | giriş yap | giriş yapın | oturum aç | oturum açın | anmelden | einloggen | connexion | se connecter | connectez vous | iniciar sesión | inicia sesión | acceder | ingresar
  | entrar | iniciar sessão | fazer login | accedi | inloggen | aanmelden | zaloguj | zaloguj się | войти | вход | увійти | вхід | влизане | logga in | log ind | logg inn | logg på | kirjaudu | kirjaudu sisään
  | přihlásit | přihlásit se | prihlásiť sa | prijava | prijavi se | conectare | autentificare | intră în cont | bejelentkezés | belépés | logi sisse | ieiet | prisijungti
  | σύνδεση | είσοδος | تسجيل الدخول | دخول | התחברות | התחבר | כניסה | ورود | लॉग इन | लॉगिन | साइन इन | masuk | log masuk | đăng nhập | ingia
  | ログイン | サインイン | 登录 | 登入 | 登錄 | 로그인 | เข้าสู่ระบบ`;
const NEXT_WORDS = `
  next | continue | proceed | weiter | fortfahren | suivant | continuer | siguiente | continuar | próximo | próxima | seguinte | avançar | avanti | continua | volgende | doorgaan | dalej | kontynuuj | далее | продолжить
  | далі | продовжити | nästa | fortsätt | næste | fortsæt | neste | fortsett | seuraava | jatka | další | pokračovat | ďalej | pokračovať | următorul | continuă | tovább | επόμενο | συνέχεια
  | التالي | متابعة | הבא | המשך | بعدی | ادامه | आगे | जारी रखें | berikutnya | lanjutkan | selanjutnya | tiếp theo | tiếp tục | devam | devam et | ileri | sonraki
  | 次へ | 続行 | 続ける | 下一步 | 继续 | 繼續 | 다음 | 계속 | ถัดไป | ดำเนินการต่อ`;

export const LOGIN = words(LOGIN_WORDS);
export const NEXT = words(NEXT_WORDS);
/** The whole button text says "sign in" or "next": the one a filled form may be sent with. */
export const SUBMIT_TEXT = whole(`${LOGIN_WORDS} | ${NEXT_WORDS} | submit | gönder`);

export const SIGNUP = words(`
  sign ?up | register | registration | join | join now | get started | create an account | create account | create your account | create new account | open an account
  | kaydol | kaydolun | kayıt ol | kayıt olun | üye ol | üye olun | hesap oluştur | hesap oluşturun | hesabı oluştur | hesabını oluştur | başla | yeni hesap | registrieren | konto erstellen | neues konto | s['’ ]inscrire | inscription | créer un compte | créer mon compte
  | registrarse | regístrate | registro | crear cuenta | crear una cuenta | cadastrar | cadastre se | criar conta | criar uma conta | registar | registrati | iscriviti | crea account | crea un account
  | registreren | account aanmaken | zarejestruj | zarejestruj się | załóż konto | rejestracja | зарегистрироваться | регистрация | создать аккаунт | зареєструватися | реєстрація | skapa konto | registrera
  | opret konto | opprett konto | registrer | rekisteröidy | luo tili | registrovat | vytvořit účet | zaregistrovať | vytvoriť účet | înregistrare | creează cont | regisztráció | εγγραφή
  | إنشاء حساب | تسجيل جديد | הרשמה | הירשם | ثبت نام | साइन अप | खाता बनाएं | daftar | buat akun | đăng ký | tạo tài khoản
  | 新規登録 | 会員登録 | アカウント作成 | アカウントを作成 | 注册 | 註冊 | 创建账户 | 회원 ?가입 | 가입하기 | สมัครสมาชิก`);

/** Choosing a new password on an existing account. */
export const CHANGE = words(`
  set password | set new password | change password | change your password | update password | update your password | save password | şifre belirle | şifreyi değiştir | şifre değiştir | şifreyi güncelle | parolayı değiştir | yeni şifre
  | passwort ändern | passwort festlegen | changer le mot de passe | modifier le mot de passe | cambiar contraseña | cambiar la contraseña | alterar senha | mudar senha | cambia password | modifica password
  | wachtwoord wijzigen | zmień hasło | изменить пароль | сменить пароль | змінити пароль | ändra lösenord | byt lösenord | skift adgangskode | endre passord | vaihda salasana | změnit heslo | zmeniť heslo
  | schimbă parola | jelszó módosítása | αλλαγή κωδικού | تغيير كلمة المرور | שינוי סיסמה | تغییر رمز عبور | ganti kata sandi | ubah kata sandi | đổi mật khẩu
  | パスワード変更 | パスワードを変更 | 修改密码 | 更改密码 | 變更密碼 | 비밀번호 변경 | เปลี่ยนรหัสผ่าน`);
export const RESET = words(`
  reset password | reset your password | password reset | create password | create new password | choose a new password | recover account | şifre oluştur | şifre sıfırla | şifreyi sıfırla | şifre sıfırlama | parolayı sıfırla
  | passwort zurücksetzen | réinitialiser le mot de passe | réinitialisation du mot de passe | restablecer contraseña | restablecer la contraseña | redefinir senha | repor palavra passe | reimposta password | wachtwoord resetten
  | resetuj hasło | zresetuj hasło | сбросить пароль | сброс пароля | скинути пароль | återställ lösenord | nulstil adgangskode | tilbakestill passord | nollaa salasana | obnovit heslo | obnoviť heslo | resetare parolă
  | jelszó visszaállítása | επαναφορά κωδικού | إعادة تعيين كلمة المرور | איפוס סיסמה | بازیابی رمز عبور | atur ulang kata sandi | đặt lại mật khẩu
  | パスワード再設定 | パスワードをリセット | 重置密码 | 重設密碼 | 비밀번호 재설정 | รีเซ็ตรหัสผ่าน`);
export const PASSWORDLESS = words(`
  magic link | passwordless | e ?mail me a (?:log ?in )?link | e ?mail me a sign ?in link | send link | send login link | send sign in link | send magic link | email me a code | send code | send login code | get a code | get code | sign in with e ?mail link
  | giriş bağlantısı gönder | bağlantı gönder | sihirli bağlantı | kod gönder | şifresiz giriş | anmeldelink senden | link senden | code senden | recevoir un lien | envoyer le lien | envoyer un code | recevoir un code
  | enviar enlace | enviar código | enviar link | invia link | invia codice | stuur link | code versturen | wyślij link | wyślij kod | получить код | отправить код | отримати код | надіслати код
  | コードを送信 | 获取验证码 | 發送驗證碼 | 发送验证码 | 인증번호 받기 | 인증번호 전송`);

/** Forms about something else than signing in. */
export const OTHER = /subscribe|newsletter|abone|bülten|search|\bara(?:ma)?\b|contact|iletişim|comment|yorum|send|gönder|checkout|payment|ödeme|coupon|kupon|save|kaydet|update|güncelle|profile|profil|settings|ayarlar|delete|remove|sil\b|unsubscribe|forgot|unuttum|reset|sıfırla|abonnieren|s'abonner|suscribir|assinar|iscriviti alla|подписаться|підписатися|購読|订阅|訂閱|구독|suchen|rechercher|buscar|cerca\b|zoeken|szukaj|поиск|пошук|検索|搜索|搜尋|검색/u;
export const PAYMENT = /checkout|payment|credit card|ödeme|kredi kart|kreditkarte|carte bancaire|tarjeta de crédito|cartão de crédito|carta di credito/;
export const VERIFY = /verify|doğrula|dogrula|confirm code|bestätigen|verifizieren|vérifier|verificar|verifica|verifiëren|zweryfikuj|подтвердить|підтвердити|verifiera|bekræft|vahvista|ověřit|تحقق|אמת|認証|验证|驗證|인증|xác minh|verifikasi/u;

/** Buttons that never send the credentials: helpers, other sign-in providers, destructive actions. */
export const IGNORE_ACTION = /forgot|unut|google|apple|facebook|microsoft|github|passkey|geçiş anahtarı|show|göster|hide|gizle|back|geri|cancel|iptal|delete|sil\b|clear|temizle|close|kapat|vergessen|oublié|olvid|esquec|dimenticat|vergeten|zapomnia|забыли|забули|anzeigen|afficher|mostrar|zurück|retour|volver|voltar|abbrechen|annuler|cancelar|glömt|glemt|unohd|zapomn|zabudli|elfelejt|uitat|ξεχάσ|نسيت|שכח|فراموش|भूल|\blupa\b|quên|ลืม|忘れ|忘记|忘記|잊/u;
/** Submit buttons that create or change something: never pressed after a fill. */
export const NOT_SUBMIT = /create|save|kaydet|update|güncelle/i;

// --- How a submission ended -----------------------------------------------------

export const ERROR_TEXT = /incorrect|invalid|wrong|fail(?:ed|ure)|\berror\b|(?:do|does|did)(?:n'?t| not) match|not (?:recogni[sz]ed|found|valid|correct)|denied|try again|too many|locked out|hatalı|yanlış|geçersiz|başarısız|bulunamadı|eşleşmiyor|tekrar dene|falsch|ungültig|fehl(?:er|geschlagen)|stimmt nicht|incorrecte?|invalide|erreur|échou|incorrect[oa]|inválid|no coincide|erróne|errad|errat|non valid|non corrett|onjuist|ongeldig|nieprawidłow|błęd|неверн|неправильн|ошибк|невірн|помилк|грешн|felaktig|ogiltig|forkert|ugyldig|\bfeil\b|virheelli|väärä|nesprávn|chybn|neplatn|greșit|incorect|helytelen|hibás|érvénytelen|λάθος|εσφαλμέν|غير صحيح|خطأ|שגוי|לא נכונ|اشتباه|نادرست|गलत|अमान्य|\bsalah\b|tidak valid|không đúng|không hợp lệ|正しくありません|間違|無効|エラー|错误|錯誤|不正确|不正確|无效|無效|잘못|올바르지|일치하지|ไม่ถูกต้อง/u;
export const SUCCESS_TEXT = /success|welcome|signed in|logged in|password (?:was |has been |is )?(?:changed|updated|saved|reset)|account (?:was |has been )?created|başarı(?:lı|yla)|hoş geldin|güncellendi|değiştirildi|oluşturuldu|erfolgreich|willkommen|geändert|succès|réussi|bienvenue|modifié|éxito|bienvenid|actualizad|cambiad|sucesso|bem[ -]vindo|alterad|riuscit|benvenut|aggiornat|gelukt|welkom|gewijzigd|sukces|pomyślnie|witaj|zmienion|успешн|добро пожаловать|изменён|изменен|успішн|ласкаво просимо|змінен|välkommen|velkommen|onnistui|tervetuloa|úspěšn|vítejte|succes|bun venit|sikeres|επιτυχ|بنجاح|مرحبا|בהצלחה|ברוך הבא|موفقیت|सफल|berhasil|thành công|成功|ようこそ|変更しました|欢迎|歡迎|已更新|완료|환영|สำเร็จ/u;
