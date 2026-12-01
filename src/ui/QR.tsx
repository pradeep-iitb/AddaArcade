import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

/** QR code of a link, drawn as crisp SVG on an ivory tile. */
export function QR({ value, size = 180 }: { value: string; size?: number }) {
  const [svg, setSvg] = useState<string>('');
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1f1b17', light: '#f7f1e3' },
    })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(''));
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div
      className="overflow-hidden rounded-2xl bg-ivory p-2 shadow-[0_10px_24px_-12px_rgb(0_0_0/0.7)] [&_svg]:h-full [&_svg]:w-full"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`QR code for ${value}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
