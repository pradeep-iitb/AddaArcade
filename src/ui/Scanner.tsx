import { useEffect, useRef, useState } from 'react';
import { CameraOff } from 'lucide-react';
import { normalizeCode } from '../net/protocol';
import { haptic, play } from '../lib/feedback';

/** In-app camera QR scanner. html5-qrcode is loaded lazily so it doesn't weigh down first load. */
export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    let scanner: { stop(): Promise<void>; clear(): void; isScanning?: boolean } | null = null;
    let cancelled = false;
    const id = 'qr-reader';
    (async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled || !box.current) return;
        const s = new Html5Qrcode(id, { verbose: false });
        scanner = s;
        await s.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: (w: number, h: number) => ({ width: Math.min(w, h) * 0.72, height: Math.min(w, h) * 0.72 }) },
          (text: string) => {
            if (done.current) return;
            const code = normalizeCode(text);
            if (code) {
              done.current = true;
              play('chip');
              haptic('success');
              onCode(code);
            }
          },
          () => {},
        );
      } catch (e) {
        const msg = String((e as Error)?.message ?? e);
        setError(
          /permission|notallowed/i.test(msg)
            ? 'Camera access was blocked. Allow the camera for this site in your browser settings, or type the code instead.'
            : 'Couldn’t start the camera. Type the 4-digit code instead.',
        );
      }
    })();
    return () => {
      cancelled = true;
      if (scanner?.isScanning) {
        scanner
          .stop()
          .then(() => scanner?.clear())
          .catch(() => {});
      }
    };
  }, [onCode]);

  return (
    <div className="space-y-3">
      <div className="relative mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-3xl bg-black ring-1 ring-line-strong">
        <div id="qr-reader" ref={box} className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-[15px] text-[#f3eddf]">
            <CameraOff size={34} className="text-[#d6b06a]" />
            {error}
          </div>
        )}
      </div>
      {!error && <p className="text-center text-[14px] text-text-2">Point at the QR code on the host’s screen.</p>}
    </div>
  );
}
