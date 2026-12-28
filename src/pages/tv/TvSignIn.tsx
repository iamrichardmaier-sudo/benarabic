/**
 * Signing a TV in. Typing a password with a remote is miserable, so the TV
 * shows a code and a QR code; the phone, already signed in, approves it at
 * /tv/link. Email and password stay available for anyone without a phone.
 */
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { supabase } from '@/integrations/supabase/client';
import { finishPairing, formatCode, linkUrl, pollPairing, startPairing, type PairStart } from '@/lib/tv';
import { useTvKeys } from './useTvKeys';

const POLL_MS = 3000;

function CodeSignIn({ onEmail }: { onEmail: () => void }) {
  const [pair, setPair] = useState<PairStart | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;

    const begin = async () => {
      try {
        const p = await startPairing();
        if (stopped) return;
        setPair(p);
        setError(null);
        setQr(await QRCode.toDataURL(linkUrl(p.code), { margin: 0, width: 600, color: { dark: '#2b2118', light: '#ffffff' } }));
        const tick = async () => {
          if (stopped) return;
          try {
            const r = await pollPairing(p.code, p.secret);
            if (stopped) return;
            if (r.status === 'approved') {
              await finishPairing(r.tokenHash); // useAuth sees the session and the review opens
              return;
            }
            if (r.status === 'expired') {
              void begin();
              return;
            }
          } catch (e) {
            // A network blip, or the sign-in token was refused: say so and keep going.
            if (e instanceof Error && /token|otp|expired/i.test(e.message)) {
              setError('That sign-in did not go through. Try the new code.');
              void begin();
              return;
            }
          }
          timer = window.setTimeout(tick, POLL_MS);
        };
        timer = window.setTimeout(tick, POLL_MS);
      } catch {
        if (stopped) return;
        setError('Could not reach Wazn. Trying again…');
        timer = window.setTimeout(begin, 5000);
      }
    };

    void begin();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, []);

  useTvKeys((action) => {
    if (action === 'select') {
      onEmail();
      return true;
    }
    return false;
  });

  return (
    <main className="tv-main">
      <div className="tv-pair">
        <div>
          <h1>Sign in to Wazn</h1>
          <ol className="tv-steps">
            <li>On your phone, scan the code or go to <b>waznarabic.com/tv/link</b></li>
            <li>Enter this code:</li>
          </ol>
          <div className="tv-code">{pair ? formatCode(pair.code) : '··· ···'}</div>
          <div className="tv-small">The code changes every 10 minutes.</div>
          {error && <div className="tv-error">{error}</div>}
          <div className="tv-actions" style={{ justifyContent: 'flex-start' }}>
            <button className="tv-action focus" onClick={onEmail} tabIndex={-1}>
              Use email and password instead
            </button>
          </div>
        </div>
        <div>
          <div className="tv-qr">{qr && <img src={qr} alt="QR code to sign in" />}</div>
          <div className="tv-qr-cap">Scan with your phone's camera</div>
        </div>
      </div>
    </main>
  );
}

function EmailSignIn({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const fields = [emailRef, passwordRef, submitRef, backRef];
  const [focus, setFocus] = useState(0);

  useEffect(() => {
    fields[focus].current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message);
  };

  useTvKeys((action, e) => {
    const typing = e.target instanceof HTMLInputElement;
    switch (action) {
      case 'up':
        setFocus((f) => Math.max(0, f - 1));
        return true;
      case 'down':
        setFocus((f) => Math.min(fields.length - 1, f + 1));
        return true;
      case 'select':
        if (focus === 0) setFocus(1);
        else if (focus === 1 || focus === 2) void submit();
        else onBack();
        return true;
      case 'back':
        // Backspace inside a field deletes a letter; only the remote's Back leaves.
        if (typing && e.key === 'Backspace') return false;
        onBack();
        return true;
    }
    return false;
  });

  return (
    <main className="tv-main">
      <form className="tv-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h1>Sign in with email</h1>
        <input ref={emailRef} type="email" placeholder="Email" autoComplete="username" value={email}
          onChange={(e) => setEmail(e.target.value)} onFocus={() => setFocus(0)} />
        <input ref={passwordRef} type="password" placeholder="Password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} onFocus={() => setFocus(1)} />
        <button ref={submitRef} type="submit" className={`tv-action${focus === 2 ? ' focus' : ''}`} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button ref={backRef} type="button" className={`tv-action${focus === 3 ? ' focus' : ''}`} onClick={onBack}>
          Back to the code
        </button>
        {error && <div className="tv-error">{error}</div>}
      </form>
    </main>
  );
}

const TvSignIn = () => {
  const [mode, setMode] = useState<'code' | 'email'>('code');
  return mode === 'code' ? <CodeSignIn onEmail={() => setMode('email')} /> : <EmailSignIn onBack={() => setMode('code')} />;
};

export default TvSignIn;
