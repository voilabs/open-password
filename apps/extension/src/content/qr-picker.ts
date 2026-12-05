/**
 * Sayfada QR seçici. Popup'taki "QR tara" ile (activeTab) yalnızca o sekmeye enjekte edilir.
 *
 *  - Bir öğenin (QR resmi, canvas, svg…) üzerine gelip TIKLA → o öğenin alanı
 *  - veya fareyle bir ALAN ÇİZ → o dikdörtgen
 *  - Esc → iptal
 *
 * Yalnızca seçilen dikdörtgenin koordinatları background'a gider; ekran görüntüsünü
 * background alır ve sadece o bölgeyi çözer. Sayfa içeriği okunmaz.
 */

import { t } from '../shared/i18n';

declare global {
  interface Window {
    __opQrPicker?: boolean;
  }
}

(() => {
  if (window.__opQrPicker) return;
  window.__opQrPicker = true;

  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .layer { position: fixed; inset: 0; cursor: crosshair; background: rgba(8,10,16,.35); }
      .hl, .sel { position: fixed; pointer-events: none; border-radius: 10px; box-sizing: border-box; }
      .hl { border: 2px solid #4d84ff; background: rgba(77,132,255,.12); box-shadow: 0 0 0 9999px rgba(8,10,16,.25); transition: all .08s ease; }
      .sel { border: 2px dashed #fff; background: rgba(77,132,255,.18); }
      .tip {
        position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
        font: 500 13px/1.3 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; color: #eef0f4;
        background: rgba(24,27,33,.96); border: 1px solid rgba(255,255,255,.08); border-radius: 999px;
        padding: 9px 16px; box-shadow: 0 12px 30px -10px rgba(0,0,0,.6); pointer-events: none; white-space: nowrap;
      }
      .tip b { color: #7aa5ff; font-weight: 600; }
    </style>
    <div class="layer"></div>
    <div class="hl" hidden></div>
    <div class="sel" hidden></div>
    <div class="tip"></div>`;
  const tip = root.querySelector<HTMLDivElement>('.tip')!;
  tip.textContent = t('qrPickerTip');
  const layer = root.querySelector<HTMLDivElement>('.layer')!;
  const hl = root.querySelector<HTMLDivElement>('.hl')!;
  const sel = root.querySelector<HTMLDivElement>('.sel')!;
  document.documentElement.appendChild(host);

  type R = { x: number; y: number; w: number; h: number };
  const place = (el: HTMLElement, r: R | null): void => {
    el.hidden = !r;
    if (r) Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  };

  /** Fare altındaki, QR olması muhtemel öğe (katmanı geçici olarak yok sayarak). */
  function elementAt(x: number, y: number): Element | null {
    host.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    host.style.pointerEvents = '';
    if (!el || el === document.documentElement || el === document.body) return null;
    return el.closest('img, canvas, svg, picture, video, [role="img"]') ?? el;
  }

  function rectOf(el: Element): R | null {
    const b = el.getBoundingClientRect();
    if (b.width < 16 || b.height < 16) return null;
    const pad = 6; // QR'ın beyaz kenarı (quiet zone) için biraz pay
    return { x: b.left - pad, y: b.top - pad, w: b.width + pad * 2, h: b.height + pad * 2 };
  }

  let start: { x: number; y: number } | null = null;
  let dragging = false;

  layer.addEventListener('mousemove', (e) => {
    if (start) {
      const r = { x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY), w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y) };
      dragging = dragging || r.w > 6 || r.h > 6;
      if (dragging) {
        place(hl, null);
        place(sel, r);
      }
      return;
    }
    const el = elementAt(e.clientX, e.clientY);
    place(hl, el ? rectOf(el) : null);
  });

  layer.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    start = { x: e.clientX, y: e.clientY };
    dragging = false;
  });

  layer.addEventListener('mouseup', (e) => {
    if (!start) return;
    let r: R | null;
    if (dragging) {
      r = { x: Math.min(start.x, e.clientX), y: Math.min(start.y, e.clientY), w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y) };
    } else {
      const el = elementAt(e.clientX, e.clientY);
      r = el ? rectOf(el) : null;
    }
    start = null;
    dragging = false;
    if (!r || r.w < 16 || r.h < 16) return;
    finish(r);
  });

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cleanup();
    void chrome.runtime.sendMessage({ type: 'content:qr-cancel', payload: {} }).catch(() => undefined);
  };
  window.addEventListener('keydown', onKey, true);

  function cleanup(): void {
    window.removeEventListener('keydown', onKey, true);
    host.remove();
    window.__opQrPicker = false;
  }

  function finish(r: R): void {
    cleanup();
    // Katman ekran görüntüsüne girmesin: iki kare bekle, sonra bildir
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        void chrome.runtime
          .sendMessage({
            type: 'content:qr-region',
            payload: { rect: r, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight },
          })
          .catch(() => undefined);
      }),
    );
  }
})();

export {};
