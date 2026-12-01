import type { FlashCard } from './spaced-repetition';
import { verbClass } from './conjugation';
import { normalizeArabicIgnoreShortVowels } from './arabic-normalize';
import { bundledEntryFor, participlesFor } from './verb-entries';
import type { Participle } from './verb-table';

/**
 * The participle drill: a verb, its form, its two participles typed out, and
 * what each participle means.
 */

export const FORMS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'] as const;

export interface ParticipleItem {
  key: string;
  root: string;
  form: string;
  past: string;
  present: string;
  /** The verb's own English, shown at the end. */
  english: string | null;
  active: Participle;
  passive: Participle;
  /** Hollow, defective, doubled or hamza root. */
  hard: boolean;
  /** The bank words behind the verb, which tie it to decks. */
  wordIds: string[];
}

const HAMZA = /[أإآءؤئ]/;

/** Weak roots are the hard ones: hollow, defective, doubled, or with a hamza. */
export function isHardRoot(root: string): boolean {
  return verbClass(root) !== 'sound' || HAMZA.test(root);
}

/**
 * One item per verb (root + form) on the learner's cards, with both
 * participles and their English. Verbs with no paradigm, or no English for
 * a participle, are left out: there would be nothing to ask.
 */
export function participleItems(cards: FlashCard[]): ParticipleItem[] {
  const byKey = new Map<string, ParticipleItem>();
  for (const card of cards) {
    if (card.wordType !== 'verb' || !card.root || !card.verbForm || !card.pastTense || !card.presentTense) continue;
    const key = `${card.root}|${card.verbForm}`;
    const seen = byKey.get(key);
    if (seen) {
      if (card.wordId && !seen.wordIds.includes(card.wordId)) seen.wordIds.push(card.wordId);
      continue;
    }
    const parts = participlesFor({ root: card.root, form: card.verbForm, past: card.pastTense, present: card.presentTense });
    if (!parts?.active.ar || !parts.passive.ar || !parts.active.en || !parts.passive.en) continue;
    byKey.set(key, {
      key,
      root: card.root,
      form: card.verbForm,
      past: card.pastTense,
      present: card.presentTense,
      english: bundledEntryFor({ root: card.root, form: card.verbForm, past: card.pastTense })?.english ?? card.english ?? null,
      active: parts.active,
      passive: parts.passive,
      hard: isHardRoot(card.root),
      wordIds: card.wordId ? [card.wordId] : [],
    });
  }
  return [...byKey.values()];
}

// -- Grading ---------------------------------------------------------------------

const VOWEL = /[َُِ]/;
const MARKS = /[ًٌٍَُِّْٰ]/;

/** Letters with the short vowel (fatha, damma or kasra) each one carries. */
function voweled(word: string): { letter: string; vowel: string | null }[] {
  const out: { letter: string; vowel: string | null }[] = [];
  for (const ch of word.normalize('NFC')) {
    if (MARKS.test(ch)) {
      if (out.length && VOWEL.test(ch)) out[out.length - 1].vowel = ch;
      continue;
    }
    if (/\s/.test(ch)) continue;
    out.push({ letter: ch, vowel: null });
  }
  return out;
}

const VOWEL_NAME: Record<string, string> = { 'َ': 'fatḥa', 'ِ': 'kasra', 'ُ': 'ḍamma' };

export interface Grade {
  ok: boolean;
  /** Why it was marked wrong, when there is something specific to say. */
  note?: string;
}

/**
 * Letters must match. Where the active and passive share their letters
 * (مُعَلِّم / مُعَلَّم), the vowel that tells them apart must be typed too;
 * every other short vowel is forgiven.
 */
export function gradeParticiple(typed: string, expected: string, other: string): Grade {
  const n = normalizeArabicIgnoreShortVowels;
  const t = n(typed);
  const want = n(expected);
  // A defective active ends in tanwin (رامٍ); رامي is the same word.
  const altWant = /ٍ\s*$/.test(expected) ? want + 'ي' : null;
  if (t !== want && t !== altWant) {
    const noShadda = (x: string) => x.replace(/ّ/g, '');
    if (noShadda(t) === noShadda(want)) return { ok: false, note: `The shadda (ّ) is part of the word: ${expected}.` };
    return { ok: false };
  }
  if (n(other) !== want) return { ok: true };

  const a = voweled(expected);
  const b = voweled(other);
  const u = voweled(typed);
  if (a.length !== b.length || a.length !== u.length) return { ok: true };
  for (let i = 0; i < a.length; i++) {
    if (a[i].vowel && b[i].vowel && a[i].vowel !== b[i].vowel) {
      if (u[i].vowel !== a[i].vowel) {
        const name = VOWEL_NAME[a[i].vowel!] ?? 'vowel';
        return { ok: false, note: `Same letters as the other participle: the ${name} on ${a[i].letter} tells them apart.` };
      }
    }
  }
  return { ok: true };
}

// -- Meanings ----------------------------------------------------------------------

function shuffled<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const plain = (en: string) => en.toLowerCase().replace(/[^a-z ]/g, '').trim();

/**
 * Four meanings to choose from: the right one and three others of the same
 * kind (active meanings for an active, passive for a passive), drawn from the
 * other verbs, never repeating the right answer's wording.
 */
export function meaningChoices(
  item: ParticipleItem,
  which: 'active' | 'passive',
  pool: ParticipleItem[],
  rnd: () => number = Math.random,
): string[] {
  const right = item[which].en!;
  const seen = new Set([plain(right), plain(item[which === 'active' ? 'passive' : 'active'].en ?? '')]);
  const others: string[] = [];
  for (const p of shuffled(pool, rnd)) {
    if (p.key === item.key) continue;
    const en = p[which].en;
    if (!en || seen.has(plain(en))) continue;
    seen.add(plain(en));
    others.push(en);
    if (others.length === 3) break;
  }
  return shuffled([right, ...others], rnd);
}
