/**
 * /tv/link, on a phone that is signed in: approve the code a TV is showing,
 * which signs that TV into this account (see supabase/functions/tv-pair).
 */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import WaznLogo from '@/components/WaznLogo';
import { useAuth } from '@/hooks/useAuth';
import { approvePairing, cleanCode, formatCode } from '@/lib/tv';

const TvLink = () => {
  const { user } = useAuth();
  const initial = new URLSearchParams(window.location.search).get('code') ?? '';
  const [code, setCode] = useState(formatCode(initial));
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanCode(code).length !== 6) {
      setError('The code on the TV has six letters and numbers.');
      return;
    }
    setState('busy');
    setError(null);
    try {
      await approvePairing(code);
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign the TV in.');
      setState('idle');
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <WaznLogo size={44} className="text-primary justify-center" />
        {state === 'done' ? (
          <>
            <h1 className="text-2xl font-bold">Your TV is signed in</h1>
            <p className="text-muted-foreground">Your cards are opening on the TV now. You can put your phone away.</p>
            <Button asChild variant="outline">
              <a href="/">Back to Wazn</a>
            </Button>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="text-2xl font-bold">Sign in your TV</h1>
            <p className="text-muted-foreground">Enter the code Wazn is showing on your TV.</p>
            <Input
              value={code}
              onChange={(e) => setCode(formatCode(e.target.value).slice(0, 7))}
              placeholder="ABC-DEF"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="h-14 text-center text-2xl font-mono tracking-[0.2em] uppercase"
              aria-label="Code from the TV"
            />
            <Button type="submit" className="w-full h-12" disabled={state === 'busy'}>
              {state === 'busy' ? 'Signing in…' : 'Sign in the TV'}
            </Button>
            {error && <p className="text-destructive text-sm">{error}</p>}
            <p className="text-xs text-muted-foreground">
              This signs the TV into {user?.email ?? 'your account'}. Only enter a code that is on your own TV.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};

export default TvLink;
