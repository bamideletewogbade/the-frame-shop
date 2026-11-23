'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/**
 * A QR code for a link, drawn as SVG in the browser so it prints sharp at any
 * size. Medium error correction survives a crease or a smudge on a card.
 */
export function QrCode({ value, size = 160, label }: { value: string; size?: number; label: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#1C1A17', light: '#FFFFFF' } })
      .then((markup) => { if (live) setSvg(markup); })
      .catch(() => { if (live) setSvg(''); });
    return () => { live = false; };
  }, [value]);
  return (
    <span className="qr" role="img" aria-label={label} style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}
