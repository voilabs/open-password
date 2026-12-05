/**
 * Passkey köprüsü (ISOLATED world, document_start).
 *
 * Sayfa dünyasındaki yakalayıcı (webauthn-main.ts) ile background arasında
 * mesaj taşır. Kendi başına hiçbir karar vermez; background, tarayıcının verdiği
 * gerçek sekme adresine göre doğrular ve kullanıcıdan onay alır.
 *
 * Sayfa yüklenir yüklenmez çalışmalıdır: siteler (ör. koşullu passkey önerisi)
 * navigator.credentials.get'i ilk anda çağırabilir.
 */

const SRC_MAIN = 'op-webauthn-main';
const SRC_CONTENT = 'op-webauthn-content';

type Reply =
  | { status: 'ok'; credential: Record<string, unknown> }
  | { status: 'fallback' }
  | { status: 'error'; name: string; message: string };

function reply(id: string, r: Reply): void {
  window.postMessage({ source: SRC_CONTENT, id, reply: r }, location.origin);
}

if (window.top === window) {
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data as { source?: string; id?: string; kind?: string; options?: unknown } | null;
    if (d?.source !== SRC_MAIN || typeof d.id !== 'string') return;
    const id = d.id;

    if (d.kind === 'abort') {
      void chrome.runtime.sendMessage({ type: 'content:webauthn-abort', payload: { requestId: id } }).catch(() => undefined);
      return;
    }
    if (d.kind !== 'create' && d.kind !== 'get') return;

    chrome.runtime
      .sendMessage({ type: 'content:webauthn', payload: { requestId: id, kind: d.kind, options: d.options } })
      .then((res: { ok?: boolean; data?: Reply } | undefined) => reply(id, res?.ok && res.data ? res.data : { status: 'fallback' }))
      // Eklenti yeniden yüklendi / background yanıt vermedi → tarayıcının kendi passkey akışı
      .catch(() => reply(id, { status: 'fallback' }));
  });
}
