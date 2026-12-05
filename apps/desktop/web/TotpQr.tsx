import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toOtpauthUri } from '../../../src/core/totp';
import type { TotpConfig } from '../../../src/core/types';

export function TotpQr({ config }: { config: TotpConfig }) {
  const [visible, setVisible] = useState(false);
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const uri = toOtpauthUri(config);
  useEffect(() => {
    let active = true;
    setImage(''); setError('');
    if (visible) void QRCode.toDataURL(uri, { width: 256, margin: 4, errorCorrectionLevel: 'M' }).then(value => { if (active) setImage(value); }).catch(() => { if (active) setError('Could not generate the QR code.'); });
    return () => { active = false; };
  }, [visible, uri]);
  return <div className="totp-qr"><button type="button" className="btn ghost sm" aria-expanded={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide 2FA QR' : 'Show 2FA QR'}</button>
    {visible && <><p className="muted small">Scan with your authenticator. This QR contains the 2FA secret; keep it private.</p>{image && <img src={image} width={256} height={256} alt="2FA authenticator setup QR" />}</>}
    {error && <p role="alert" className="err">{error}</p>}
  </div>;
}
