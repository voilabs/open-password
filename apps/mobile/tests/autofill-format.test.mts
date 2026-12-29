// Autofill biçimi birlikte çalışabilirlik testi: uygulamanın yazdığını standart ECDH + HKDF + AES-GCM (yerel tarafın ilkeleri) çözebiliyor mu?
// Çalıştır: npm run test:autofill
import { createECDH, hkdfSync, createDecipheriv } from 'node:crypto';
import { buildSnapshot, unb64 } from '../src/lib/autofill/format';
const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
const pub = ecdh.getPublicKey();
const base = { tags: [], notes: '', favorite: false, customFields: [], createdAt: '', updatedAt: '' };
const entries = [
  { ...base, id: 'e1', title: 'Gmail', username: 'ali', email: 'ali@x.com', password: 'şifre-ğüİ', icon: 'data:image/png;base64,AAAA', urls: ['https://accounts.google.com', 'http://insecure.com'] },
  { ...base, id: 'e2', title: 'App', username: 'veli', password: 'p2', icon: 'https://tracker.example/x.png', urls: ['android://com.example.app', 'login.example.co.uk'] },
  { ...base, id: 'e3', title: 'No url', username: 'x', password: 'p', urls: [] },
] as never;
const snap = buildSnapshot('default', 'Kişisel', entries, Buffer.from(pub).toString('base64'));
console.log('items', snap.items.length, JSON.stringify(snap.items.map((i) => [i.hosts, i.domains, i.packages])));
// Yalnızca kasada duran küçük resimler gider; adres olarak verilen ikon asla
if (JSON.stringify(snap.items.map((i) => i.icon ?? null)) !== JSON.stringify(['data:image/png;base64,AAAA', null])) throw new Error('icons');
for (const it of snap.items) {
  const epk = Buffer.from(unb64(snap.epk));
  const key = Buffer.from(hkdfSync('sha256', ecdh.computeSecret(epk), Buffer.concat([epk, pub]), 'open-password/autofill/v1', 32));
  const raw = Buffer.from(unb64(it.ct));
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(unb64(it.iv)));
  d.setAAD(Buffer.from(`${snap.vaultId}/${it.id}`));
  d.setAuthTag(raw.subarray(raw.length - 16));
  console.log(it.id, JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8')).password);
}
const bad = createDecipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12));
try { bad.setAuthTag(Buffer.alloc(16)); bad.final(); console.log('FAIL'); } catch { console.log('wrong key rejected'); }
