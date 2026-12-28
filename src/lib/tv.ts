/**
 * The TV version of the review session (/tv), driven by a TV remote.
 *
 * Kept apart from the page so the parts that decide things (which button did
 * what, what an answer shows) can be tested without a TV.
 */
import type { FlashCard } from './spaced-repetition';
import { supabase } from '@/integrations/supabase/client';

export type TvAction = 'select' | 'left' | 'right' | 'up' | 'down' | 'replay' | 'back';

/**
 * What a key press on the remote means.
 *
 * A Google TV remote's D-pad arrives in the page as the arrow keys and its
 * centre button as Enter. The play/pause button replays the word. Back is
 * caught by the Android app and handed to the page (see android/), and is
 * also Escape/Backspace for a keyboard.
 */
export function tvAction(e: Pick<KeyboardEvent, 'key' | 'keyCode'>): TvAction | null {
  switch (e.key) {
    case 'Enter':
    case ' ':
    case 'Select':
      return 'select';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'MediaPlayPause':
    case 'MediaPlay':
    case 'MediaPause':
    case 'r':
      return 'replay';
    case 'Escape':
    case 'Backspace':
    case 'GoBack':
    case 'BrowserBack':
      return 'back';
  }
  // Older TV browsers send only a keyCode.
  switch (e.keyCode) {
    case 13:
    case 23: // DPAD_CENTER
      return 'select';
    case 37:
      return 'left';
    case 39:
      return 'right';
    case 38:
      return 'up';
    case 40:
      return 'down';
    case 179:
    case 85: // MEDIA_PLAY_PAUSE
      return 'replay';
    case 27:
    case 8:
    case 4: // BACK
      return 'back';
  }
  return null;
}

/** "ABCDEF" shown as "ABC-DEF": two halves are easier to read across a room. */
export function formatCode(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
}

/** Whatever was typed, as the code the server knows ("abc-def " → "ABCDEF"). */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const SITE = 'https://waznarabic.com';

/** Where the phone goes to sign the TV in. The QR code carries the code with it. */
export function linkUrl(code?: string): string {
  return code ? `${SITE}/tv/link?code=${encodeURIComponent(cleanCode(code))}` : `${SITE}/tv/link`;
}

/** One row of the answer side: a label and the Arabic it belongs to. */
export interface AnswerRow {
  label: string;
  value: string;
}

/** The card's other forms, in the order the phone app shows them; empty ones left out. */
export function answerRows(card: FlashCard): AnswerRow[] {
  const rows: [string, string | null | undefined][] = [
    ['Plural', card.fushaPlural],
    ['Shaami', card.shaami],
    ['Shaami plural', card.shaamiPlural],
    ['Past', card.pastTense],
    ['Present', card.presentTense],
    ['Masdar', card.masdarForm],
  ];
  const shown = new Set([card.word, card.wordVoweled].filter(Boolean));
  const out: AnswerRow[] = [];
  for (const [label, value] of rows) {
    const v = value?.trim();
    if (!v || shown.has(v)) continue;
    shown.add(v);
    out.push({ label, value: v });
  }
  for (const c of card.companionForms ?? []) {
    const v = c.form?.trim();
    if (!v || shown.has(v)) continue;
    shown.add(v);
    out.push({ label: c.label || 'Family', value: v });
  }
  return out;
}

const TYPE_LABELS: Record<string, string> = {
  verb: 'verb',
  masdar: 'masdar',
  noun: 'noun',
  adjective: 'adjective',
  participle: 'participle',
  other: '',
  sentence: 'sentence',
};

/** "ك ت ب · Form I · verb", leaving out what the card does not know. */
export function metaLine(card: FlashCard): { root: string | null; rest: string } {
  const bits: string[] = [];
  if (card.verbForm) bits.push(`Form ${card.verbForm}`);
  const type = card.wordType ? TYPE_LABELS[card.wordType] : '';
  if (type) bits.push(type);
  const root = card.root?.trim() || null;
  return { root, rest: bits.join(' · ') };
}

// ------------------------------------------------------------------ pairing

export interface PairStart {
  code: string;
  secret: string;
  expiresIn: number;
}

export type PairPoll = { status: 'waiting' } | { status: 'expired' } | { status: 'approved'; tokenHash: string };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('tv-pair', { body });
  if (error) {
    // The function's own message, when it sent one, says more than "non-2xx".
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  return data as T;
}

/** The TV asks for a code to show. */
export function startPairing(): Promise<PairStart> {
  return call<PairStart>({ action: 'start' });
}

/** The TV asks whether the phone has said yes. */
export function pollPairing(code: string, secret: string): Promise<PairPoll> {
  return call<PairPoll>({ action: 'poll', code, secret });
}

/** The phone, signed in, says yes to a code. */
export async function approvePairing(code: string): Promise<void> {
  await call<{ ok: true }>({ action: 'approve', code: cleanCode(code) });
}

/** The TV trades the token the phone made for a session of its own. */
export async function finishPairing(tokenHash: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) throw error;
}
