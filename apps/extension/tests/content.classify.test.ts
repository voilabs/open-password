// @vitest-environment happy-dom
/** FieldClassifier and FormClassifier: field types, confidence, and what each form is for. */
import { beforeAll, describe, expect, it } from 'vitest';
import { ConfidenceScorer } from '../src/content/confidence-scorer';
import { MIN_CONFIDENCE } from '../src/content/field-classifier';
import { detectForms } from '../src/content/form-classifier';

beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () => ({ width: 200, height: 30, right: 200, bottom: 30 } as DOMRect);
});
const forms = (html: string) => { document.body.innerHTML = html; return detectForms(); };
const types = (html: string) => forms(html).flatMap((f) => f.fields.map((x) => x.type));

it('ConfidenceScorer stays within 0–100 and adds up evidence', () => {
  const s = new ConfidenceScorer<'a' | 'b'>().add('a', 50, 'x').add('a', 50, 'y').add('b', 60, 'z');
  expect(s.score('a')).toBe(75);
  expect(s.ranked().map((r) => r.label)).toEqual(['a', 'b']);
  expect(new ConfidenceScorer<'a'>().add('a', 400, 'x').score('a')).toBe(100);
});

describe('field types', () => {
  it.each([
    ['<form><input name="username"><input type="password"><button>Sign in</button></form>', ['username', 'current-password']],
    ['<form><input type="email"><input type="password"><button>Log in</button></form>', ['email', 'current-password']],
    ['<form><input type="tel" name="phone"><input type="password"><button>Sign in</button></form>', ['phone', 'current-password']],
    ['<form><input type="password" name="old"><input type="password" name="new"><input type="password" name="repeat"><button>Change password</button></form>', ['current-password', 'new-password', 'confirm-password']],
    ['<form><input autocomplete="one-time-code"><button>Verify</button></form>', ['otp']],
    ['<form><input type="password" name="pin" maxlength="4" inputmode="numeric"><button>OK</button></form>', ['pin']],
    ['<form><input name="color"><button>OK</button></form>', ['unknown']],
  ])('%s', (html, expected) => expect(types(html)).toEqual(expected));

  it('reports a confidence that follows the evidence', () => {
    const [weak, strong] = ['<form><input type="password"><button>x</button></form>', '<form><input type="password" autocomplete="current-password" name="password"><button>Sign in</button></form>'].map((h) => forms(h)[0]!.fields[0]!.confidence);
    expect(strong).toBeGreaterThan(weak!);
    expect(strong).toBeLessThanOrEqual(100);
    const user = forms('<form><input name="username"><input type="password"><button>Sign in</button></form>')[0]!;
    expect(user.fields.every((f) => f.confidence >= MIN_CONFIDENCE)).toBe(true);
    expect(user.confidence).toBeGreaterThanOrEqual(MIN_CONFIDENCE);
  });

  it('skips disabled, read-only, hidden and honeypot inputs', () => {
    expect(types(`<form><input type="password" disabled><input type="password" readonly><input type="password" hidden><input type="hidden" name="password">
      <input name="honeypot"><input type="password" name="password"><button>Sign in</button></form>`)).toEqual(['current-password']);
  });

  it.each([
    ['Kullanıcı adı', 'Şifre', 'Giriş yap'], ['Benutzername', 'Passwort', 'Anmelden'], ["Nom d'utilisateur", 'Mot de passe', 'Se connecter'],
    ['Usuario', 'Contraseña', 'Iniciar sesión'], ['Имя пользователя', 'Пароль', 'Войти'], ['ユーザー名', 'パスワード', 'ログイン'], ['用户名', '密码', '登录'], ['اسم المستخدم', 'كلمة المرور', 'تسجيل الدخول'],
  ])('reads labels in other languages: %s', (user, pass, go) => {
    const [form] = forms(`<form><label>${user}<input></label><label>${pass}<input type="password"></label><button>${go}</button></form>`);
    expect(form?.kind).toBe('login');
    expect(form?.username).toBeTruthy();
    expect(form?.password).toBeTruthy();
  });
});

describe('form kinds', () => {
  it.each([
    ['login', '<form><input type="email"><input type="password"><button>Sign in</button></form>'],
    ['login', '<div><input type="email"><input type="password"><button>Sign in</button></div>'],
    ['signup', '<form><input type="email"><input type="password"><button>Create account</button></form>'],
    ['change-password', '<form><input type="password"><input type="password"><input type="password"><button>Change password</button></form>'],
    ['reset-password', '<form><h2>Reset your password</h2><input type="password"><input type="password"><button>Reset password</button></form>'],
    ['otp', '<form><input autocomplete="one-time-code"><button>Verify</button></form>'],
    ['username-step', '<form><input type="email" autocomplete="username"><button>Next</button></form>'],
    ['username-step', '<form><input name="username" autocomplete="username"><button>Next</button><button>Create account</button></form>'],
    ['username-step', '<h1>Sign in to Yahoo</h1><form><input name="username"><button>Next</button><button>Create account</button></form>'],
    ['username-step', '<main><h1>Oturum açın</h1><section><input name="identifier" autocomplete="username"><button>E-posta adresinizi mi unuttunuz?</button></section><button>Sonraki</button><button>Hesap oluşturun</button></main>'],
    ['login', '<main><section><input type="password" autocomplete="current-password"><button>Forgot password?</button></section><button>Next</button></main>'],
    ['unknown', '<form><h1>Create your account</h1><input type="email" autocomplete="email"><button>Next</button><button>Sign up with a phone</button></form>'],
    ['unknown', '<h1>Settings</h1><form><input name="username"><button>Next</button></form>'],
    ['signup', '<form><input type="email"><input type="password"><button>Continue</button><button>Create account</button></form>'],
    ['unknown', '<nav><button>Log in</button></nav><section><input type="email"><button aria-label=""></button></section>'],
    ['passwordless', '<form><input type="email"><button>Email me a login link</button></form>'],
    ['unknown', '<form><input type="search" name="q"><input name="city"><button>Search</button></form>'],
  ])('%s: %s', (kind, html) => expect(forms(html)[0]?.kind).toBe(kind));
});
