/**
 * LoginFlowManager (page side): sign-ins that ask for the e-mail first and the password later.
 *
 * It only remembers which step this document is at. Which account was chosen lives in the
 * background, in memory, bound to the tab and the site; the page asks for the password when its
 * field appears and the background decides whether it still may have it.
 */

const POLL_MS = 300;
const WAIT_MS = 120_000;

export interface FlowHost {
  /** Is a fillable password field on the page now? */
  passwordReady(): boolean;
  /** Asks the background to fill the password of the account chosen in the earlier step. */
  followUp(): Promise<boolean>;
}

export class LoginFlowManager {
  readonly #host: FlowHost;
  #timer: ReturnType<typeof setInterval> | undefined;
  #waiting = false;
  /** Doldurma yapıldığı adım: "username" ise yalnızca şifre alanı belirince kart tekrar çıkar. */
  stage: 'username' | 'password' | null = null;

  constructor(host: FlowHost) {
    this.#host = host;
  }

  get waiting(): boolean {
    return this.#waiting;
  }

  noteFill(result: { filled: boolean; password: boolean }, passwordLater: boolean): void {
    if (!result.filled) return;
    this.stage = result.password ? 'password' : 'username';
    if (!result.password && passwordLater) this.#wait();
  }

  /** A new document that already shows a password field: maybe an earlier page chose the account. */
  async resume(): Promise<void> {
    if (this.#host.passwordReady()) await this.#ask();
  }

  stop(): void {
    this.#waiting = false;
    clearInterval(this.#timer);
  }

  async #ask(): Promise<void> {
    this.stop();
    if (await this.#host.followUp()) this.stage = 'password';
  }

  #wait(): void {
    this.stop();
    this.#waiting = true;
    const started = Date.now();
    // Şifre alanı genelde DOM'da gizli durur ve sınıf/stil değişimiyle görünür olur;
    // MutationObserver bunu her zaman yakalamaz, bu yüzden kısa aralıklarla kontrol edilir.
    this.#timer = setInterval(() => {
      if (Date.now() - started > WAIT_MS) this.stop();
      else if (this.#host.passwordReady()) void this.#ask();
    }, POLL_MS);
  }
}
