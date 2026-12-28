import { useEffect, useRef } from 'react';
import { tvAction, type TvAction } from '@/lib/tv';

declare global {
  interface Window {
    /** Called by the Android app when Back is pressed; true if the page used it. */
    waznTvBack?: () => boolean;
  }
}

/** Listens for the remote, always calling the latest handler. */
export function useTvKeys(handler: (action: TvAction, e: KeyboardEvent) => boolean) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = tvAction(e);
      if (action && ref.current(action, e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.waznTvBack = () => {
      const fake = new KeyboardEvent('keydown', { key: 'GoBack' });
      return ref.current('back', fake);
    };
    return () => {
      window.removeEventListener('keydown', onKey);
      delete window.waznTvBack;
    };
  }, []);
}
