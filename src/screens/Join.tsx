import { ArrowLeft, ClipboardPaste, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { normalizeCode } from '../net/protocol';
import { Button, IconButton } from '../ui/controls';
import { Sheet } from '../ui/Sheet';
import { Scanner } from '../ui/Scanner';
import { haptic, play } from '../lib/feedback';

export function Join() {
  const params = useParams();
  const navigate = useNavigate();
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Deep link: /join/4821 goes straight to the room.
  useEffect(() => {
    const code = params.code ? normalizeCode(params.code) : null;
    if (code) navigate(`/room/${code}`, { replace: true });
  }, [params.code, navigate]);

  const go = (raw = digits) => {
    const code = normalizeCode(raw);
    if (!code) {
      setError('Enter the 4 digits after ADDA-');
      play('error');
      haptic('error');
      input.current?.focus();
      return;
    }
    play('chip');
    navigate(`/room/${code}`);
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const code = normalizeCode(text);
      if (code) {
        setDigits(code);
        go(code);
      } else setError('The clipboard doesn’t contain a room code or link');
    } catch {
      setError('Paste isn’t allowed here. Type the code instead.');
    }
  };

  return (
    <main className="chrome-felt felt flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-5 safe-top safe-bottom">
        <header className="flex items-center gap-3 pt-1">
          <IconButton label="Back" onClick={() => navigate('/')}>
            <ArrowLeft size={20} />
          </IconButton>
          <h1 className="font-display text-[24px]">Join a room</h1>
        </header>

        <form
          className="flex flex-1 flex-col justify-center gap-6 py-8"
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <div>
            <label htmlFor="code" className="mb-3 block text-center text-[15px] text-text-2">
              Enter the code on the host’s screen
            </label>
            <div className="relative mx-auto flex w-fit items-center gap-2" onClick={() => input.current?.focus()}>
              <span className="mr-1 font-display text-[30px] text-text-3">ADDA-</span>
              {[0, 1, 2, 3].map((i) => {
                const filled = digits[i];
                const active = digits.length === i || (i === 3 && digits.length === 4);
                return (
                  <span
                    key={i}
                    aria-hidden
                    className={`flex h-16 w-13 items-center justify-center rounded-2xl font-display text-[34px] transition-[box-shadow,background-color] duration-150 ${
                      filled ? 'bg-ivory text-card-ink' : 'bg-panel/80 text-text-3'
                    }`}
                    style={{
                      boxShadow: active ? '0 0 0 2.5px var(--accent)' : 'inset 0 0 0 1px var(--line-strong)',
                    }}
                  >
                    {filled ?? ''}
                  </span>
                );
              })}
              <input
                ref={input}
                id="code"
                value={digits}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={4}
                autoFocus
                aria-invalid={!!error}
                aria-describedby="code-error"
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 4);
                  if (v.length > digits.length) haptic('tap');
                  setDigits(v);
                  setError(null);
                  if (v.length === 4) setTimeout(() => go(v), 120);
                }}
                className="absolute inset-0 h-full w-full cursor-text opacity-0"
              />
            </div>
            <p id="code-error" role="alert" className="mt-3 min-h-5 text-center text-[14px] font-semibold text-danger">
              {error}
            </p>
          </div>

          <Button type="submit" variant="primary" size="lg" block disabled={digits.length !== 4} quiet>
            Join table
          </Button>

          <div className="flex items-center gap-3 text-[13px] text-text-3">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button icon={<ScanLine size={18} />} onClick={() => setScanning(true)}>
              Scan QR
            </Button>
            <Button icon={<ClipboardPaste size={18} />} onClick={paste}>
              Paste link
            </Button>
          </div>
        </form>
      </div>

      <Sheet open={scanning} onClose={() => setScanning(false)} title="Scan the host’s QR">
        {scanning && (
          <Scanner
            onCode={(code) => {
              setScanning(false);
              navigate(`/room/${code}`);
            }}
          />
        )}
      </Sheet>
    </main>
  );
}
