/**
 * Sayfa dünyasında (MAIN world) çalışır: navigator.credentials.create/get
 * çağrılarını yakalayıp Open Password'e yönlendirir.
 *
 * Bu dosya bilerek İÇE AKTARIM YAPMAZ (tek parça, sınıfsal script olarak çalışmalı).
 *
 * Güvenlik:
 *  - Bu script sayfayla aynı ortamdadır; sayfa onu taklit edebilir. Bu yüzden
 *    burada hiçbir güven kararı verilmez. Origin/rpId doğrulaması ve kullanıcı onayı
 *    background'da, tarayıcının verdiği gerçek sekme adresiyle yapılır.
 *  - Kullanıcı reddederse veya kasada uygun passkey yoksa, tarayıcının ORİJİNAL
 *    WebAuthn uygulamasına (Windows Hello, telefon, güvenlik anahtarı) düşülür.
 */

(() => {
  const w = window as Window & { __opWebauthn?: boolean };
  if (w.__opWebauthn || !navigator.credentials || typeof PublicKeyCredential === 'undefined') return;
  w.__opWebauthn = true;

  const SRC_MAIN = 'op-webauthn-main';
  const SRC_CONTENT = 'op-webauthn-content';

  const nativeCreate = navigator.credentials.create.bind(navigator.credentials);
  const nativeGet = navigator.credentials.get.bind(navigator.credentials);

  // ---- base64url ----
  const toB64 = (src: BufferSource | undefined | null): string => {
    if (!src) return '';
    const u8 = src instanceof ArrayBuffer ? new Uint8Array(src) : new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    let bin = '';
    for (const b of u8) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromB64 = (s: string): ArrayBuffer => {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  };

  // ---- content script ile köprü ----
  let seq = 0;
  type Reply =
    | { status: 'ok'; credential: Record<string, unknown> }
    | { status: 'fallback' }
    | { status: 'error'; name: string; message: string };

  function ask(kind: 'create' | 'get', options: unknown, signal?: AbortSignal): Promise<Reply> {
    const id = `${Date.now()}-${++seq}`;
    if (signal?.aborted) return Promise.resolve({ status: 'error', name: 'AbortError', message: 'İşlem iptal edildi.' });
    return new Promise((resolve) => {
      const onMsg = (e: MessageEvent): void => {
        if (e.source !== window || e.data?.source !== SRC_CONTENT || e.data.id !== id) return;
        window.removeEventListener('message', onMsg);
        resolve(e.data.reply as Reply);
      };
      window.addEventListener('message', onMsg);
      signal?.addEventListener(
        'abort',
        () => {
          window.postMessage({ source: SRC_MAIN, id, kind: 'abort' }, location.origin);
          window.removeEventListener('message', onMsg);
          resolve({ status: 'error', name: 'AbortError', message: 'İşlem iptal edildi.' });
        },
        { once: true },
      );
      window.postMessage({ source: SRC_MAIN, id, kind, options }, location.origin);
    });
  }

  // ---- Yanıt nesneleri: gerçek PublicKeyCredential gibi davranmalı ----
  function define<T extends object>(proto: object, props: Record<string, unknown>): T {
    const o = Object.create(proto) as T;
    for (const [k, v] of Object.entries(props)) Object.defineProperty(o, k, { value: v, enumerable: true });
    return o;
  }

  function buildCreate(c: Record<string, string | number | string[]>): PublicKeyCredential {
    const authData = fromB64(c['authenticatorData'] as string);
    const publicKey = fromB64(c['publicKey'] as string);
    const transports = c['transports'] as string[];
    const response = define<AuthenticatorAttestationResponse>(AuthenticatorAttestationResponse.prototype, {
      clientDataJSON: fromB64(c['clientDataJSON'] as string),
      attestationObject: fromB64(c['attestationObject'] as string),
      getAuthenticatorData: () => authData,
      getPublicKey: () => publicKey,
      getPublicKeyAlgorithm: () => c['publicKeyAlgorithm'],
      getTransports: () => transports,
    });
    const id = c['id'] as string;
    return define<PublicKeyCredential>(PublicKeyCredential.prototype, {
      id,
      rawId: fromB64(id),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      response,
      getClientExtensionResults: () => ({ credProps: { rk: true } }),
      toJSON: () => ({
        id,
        rawId: id,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: { credProps: { rk: true } },
        response: {
          clientDataJSON: c['clientDataJSON'],
          attestationObject: c['attestationObject'],
          authenticatorData: c['authenticatorData'],
          publicKey: c['publicKey'],
          publicKeyAlgorithm: c['publicKeyAlgorithm'],
          transports,
        },
      }),
    });
  }

  function buildGet(c: Record<string, string>): PublicKeyCredential {
    const response = define<AuthenticatorAssertionResponse>(AuthenticatorAssertionResponse.prototype, {
      clientDataJSON: fromB64(c['clientDataJSON']!),
      authenticatorData: fromB64(c['authenticatorData']!),
      signature: fromB64(c['signature']!),
      userHandle: fromB64(c['userHandle']!),
    });
    const id = c['id']!;
    return define<PublicKeyCredential>(PublicKeyCredential.prototype, {
      id,
      rawId: fromB64(id),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      response,
      getClientExtensionResults: () => ({}),
      toJSON: () => ({
        id,
        rawId: id,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: c['clientDataJSON'],
          authenticatorData: c['authenticatorData'],
          signature: c['signature'],
          userHandle: c['userHandle'],
        },
      }),
    });
  }

  // ---- Yakalayıcılar ----
  navigator.credentials.create = async function (options?: CredentialCreationOptions): Promise<Credential | null> {
    const pk = options?.publicKey;
    if (!pk) return nativeCreate(options);
    const reply = await ask(
      'create',
      {
        rp: { id: pk.rp.id, name: pk.rp.name },
        user: { id: toB64(pk.user.id), name: pk.user.name, displayName: pk.user.displayName },
        challenge: toB64(pk.challenge),
        pubKeyCredParams: pk.pubKeyCredParams.map((p) => ({ alg: p.alg, type: p.type })),
        excludeCredentials: (pk.excludeCredentials ?? []).map((c) => ({ id: toB64(c.id) })),
      },
      options?.signal,
    );
    if (reply.status === 'ok') return buildCreate(reply.credential as Record<string, string>);
    if (reply.status === 'error') throw new DOMException(reply.message, reply.name);
    return nativeCreate(options);
  };

  navigator.credentials.get = async function (options?: CredentialRequestOptions): Promise<Credential | null> {
    const pk = options?.publicKey;
    if (!pk) return nativeGet(options);
    const reply = await ask(
      'get',
      {
        rpId: pk.rpId,
        challenge: toB64(pk.challenge),
        allowCredentials: (pk.allowCredentials ?? []).map((c) => ({ id: toB64(c.id) })),
        mediation: options?.mediation ?? 'optional',
      },
      options?.signal,
    );
    if (reply.status === 'ok') return buildGet(reply.credential as Record<string, string>);
    if (reply.status === 'error') throw new DOMException(reply.message, reply.name);
    return nativeGet(options);
  };
})();
