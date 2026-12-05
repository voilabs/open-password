import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import { decodeTotpPixels } from '../src/qr';

export interface Crop { x: number; y: number; width: number; height: number }

export function ScreenQrCapture({ onValue, onError }: { onValue: (uri: string) => void; onError: (message: string) => void }) {
  const [screens, setScreens] = useState<Array<{ id: number; name: string }>>([]);
  const [screen, setScreen] = useState('');
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [crop, setCrop] = useState<Crop | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const imageElement = useRef<HTMLImageElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void invoke<Array<{ id: number; name: string }>>('capture_screens').then(list => { if (alive.current) { setScreens(list); setScreen(String(list[0]?.id ?? '')); } }).catch(() => {});
    return () => { alive.current = false; void invoke('finish_qr_capture').catch(() => {}); };
  }, []);
  const finish = async () => {
    setImage(''); setCrop(null); setError('');
    await invoke('finish_qr_capture');
  };
  useEffect(() => {
    if (!image) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); void finish().catch(error => onError(String(error))); } };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [image]);
  const capture = async () => {
    onError(''); setError(''); setBusy(true);
    try {
      const data = await invoke<string>('begin_qr_capture', { screenId: Number(screen) });
      if (!alive.current) { await invoke('finish_qr_capture'); return; }
      setImage(data);
    } catch (error) { onError(String(error)); }
    finally { if (alive.current) setBusy(false); }
  };
  const point = (event: PointerEvent) => {
    const rect = imageElement.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)), y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)) };
  };
  const select = async (selected: Crop) => {
    const img = imageElement.current!;
    const rect = img.getBoundingClientRect();
    const xScale = img.naturalWidth / rect.width, yScale = img.naturalHeight / rect.height;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(selected.width * xScale)); canvas.height = Math.max(1, Math.round(selected.height * yScale));
    if (canvas.width * canvas.height > 16_000_000) { setError('Select a smaller area around the QR.'); return; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) { setError('Could not read this screen.'); return; }
    ctx.drawImage(img, selected.x * xScale, selected.y * yScale, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    try {
      const uri = decodeTotpPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      await finish();
      if (alive.current) onValue(uri);
    } catch (error) { setError((error as Error).message); }
  };
  return <div className="screen-qr-control">
    {screens.length > 1 && <select className="field sel" aria-label="Display to capture" value={screen} onChange={event => setScreen(event.target.value)}>{screens.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
    <button type="button" className="btn ghost sm" disabled={busy || !screen} onClick={() => void capture()}>{busy ? 'Capturing…' : 'Capture 2FA QR from screen'}</button>
    {!screens.length && <small className="muted">Screen capture unavailable. Check screen recording permissions.</small>}
    {image && createPortal(<div className="screen-qr-overlay" role="dialog" aria-modal="true" aria-label="Select the 2FA QR code" onPointerDown={event => {
      if ((event.target as HTMLElement).closest('.screen-qr-toolbar')) return;
      event.currentTarget.setPointerCapture(event.pointerId); start.current = point(event); setCrop(null); setError('');
    }} onPointerMove={event => {
      if (!start.current) return;
      const end = point(event), origin = start.current;
      setCrop({ x: Math.min(origin.x, end.x), y: Math.min(origin.y, end.y), width: Math.abs(end.x - origin.x), height: Math.abs(end.y - origin.y) });
    }} onPointerUp={event => {
      if (!start.current) return;
      const origin = start.current, end = point(event); start.current = null;
      const selected = { x: Math.min(origin.x, end.x), y: Math.min(origin.y, end.y), width: Math.abs(end.x - origin.x), height: Math.abs(end.y - origin.y) };
      if (selected.width > 8 && selected.height > 8) void select(selected);
    }} onPointerCancel={() => { start.current = null; setCrop(null); }}>
      <img ref={imageElement} src={image} draggable={false} alt="Screen captured for local QR selection" onLoad={() => { void invoke('show_qr_capture').catch(error => { void finish(); onError(String(error)); }); }} onError={() => { void finish(); onError('Could not display the captured screen.'); }} />
      <div className="screen-qr-toolbar"><b>Drag around the 2FA QR code</b><span>{error || 'Include its white border. Esc to cancel.'}</span><button autoFocus type="button" className="btn primary sm" onClick={() => void finish().catch(error => onError(String(error)))}>Cancel</button></div>
      {crop && <div className="screen-qr-selection" style={{ left: crop.x, top: crop.y, width: crop.width, height: crop.height }} />}
    </div>, document.body)}
  </div>;
}
