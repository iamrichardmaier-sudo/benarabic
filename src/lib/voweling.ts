/**
 * Voweling practice: a fully voweled sentence is shown bare, and the learner
 * puts the marks back.
 *
 * A word is read into slots, one per letter, each holding the marks the
 * reference gives that letter: a shadda or not, and one vowel (fatha, damma,
 * kasra, sukun, or one of the three tanween). The learner chooses which kinds
 * of mark are asked: the rest are shown already in place and locked, so a
 * sentence can drill only case endings, or every short vowel, or the shaddas
 * as well. Only what is asked is graded.
 */

export type Vowel = 'a' | 'u' | 'i' | 'o' | 'an' | 'un' | 'in';

export const FATHA = 'َ';
export const DAMMA = 'ُ';
export const KASRA = 'ِ';
export const SUKUN = 'ْ';
export const SHADDA = 'ّ';
export const FATHATAN = 'ً';
export const DAMMATAN = 'ٌ';
export const KASRATAN = 'ٍ';

export const VOWEL_MARK: Record<Vowel, string> = {
  a: FATHA, u: DAMMA, i: KASRA, o: SUKUN, an: FATHATAN, un: DAMMATAN, in: KASRATAN,
};
const MARK_VOWEL: Record<string, Vowel> = Object.fromEntries(
  Object.entries(VOWEL_MARK).map(([v, m]) => [m, v as Vowel]),
);

export const VOWEL_NAME: Record<Vowel, string> = {
  a: 'fatha', u: 'damma', i: 'kasra', o: 'sukun', an: 'tanween fatha', un: 'tanween damma', in: 'tanween kasra',
};

/** Every other mark that can sit on a letter: hamza marks, dagger alif, Qur'anic signs. Dropped. */
const OTHER_MARKS = /[ؐ-ؚٓ-ٰٟۖ-ۭـ]/;
/** Punctuation clinging to the edge of a word. */
const EDGE_START = /^[.,،؛:؟!?"'«»()[\]{}\-–—…]+/;
const EDGE_END = /[.,،؛:؟!?"'«»()[\]{}\-–—…]+$/;

export interface Slot {
  letter: string;
  shadda: boolean;
  vowel: Vowel | null;
}

export interface Word {
  /** Punctuation before and after the word, shown as written. */
  lead: string;
  trail: string;
  slots: Slot[];
}

/** One word into its letters and their marks. */
export function parseWord(token: string): Word {
  const lead = token.match(EDGE_START)?.[0] ?? '';
  const rest = token.slice(lead.length);
  const trail = rest.match(EDGE_END)?.[0] ?? '';
  const core = rest.slice(0, rest.length - trail.length);
  const slots: Slot[] = [];
  for (const ch of core) {
    if (ch === SHADDA) {
      if (slots.length) slots[slots.length - 1].shadda = true;
    } else if (MARK_VOWEL[ch]) {
      if (slots.length) slots[slots.length - 1].vowel = MARK_VOWEL[ch];
    } else if (OTHER_MARKS.test(ch)) {
      continue;
    } else {
      slots.push({ letter: ch, shadda: false, vowel: null });
    }
  }
  // Tanween fatha is written either before the alif that carries it (ـًا) or
  // on the alif itself (ـاً). It belongs to the letter before: one place for it.
  for (let k = 1; k < slots.length; k++) {
    const s = slots[k];
    if (s.letter === 'ا' && s.vowel === 'an' && slots[k - 1].vowel === null) {
      slots[k - 1].vowel = 'an';
      s.vowel = null;
    }
  }
  return { lead, trail, slots };
}

export function parseSentence(sentence: string): Word[] {
  return sentence.trim().split(/\s+/).filter(Boolean).map(parseWord).filter((w) => w.slots.length > 0);
}

/** A sentence is worth voweling when most of its letters carry a mark. */
export function isVoweled(sentence: string): boolean {
  const slots = parseSentence(sentence).flatMap((w) => w.slots).filter((s) => /[ء-ي]/.test(s.letter));
  if (slots.length < 6) return false;
  const marked = slots.filter((s) => s.vowel || s.shadda).length;
  return marked / slots.length >= 0.6;
}

export interface VowelSettings {
  /** Fatha, damma, kasra. */
  short: boolean;
  tanween: boolean;
  sukun: boolean;
  shadda: boolean;
  /** Every letter, or only the last voweled letter of each word (the case ending). */
  scope: 'all' | 'endings';
}

export const DEFAULT_SETTINGS: VowelSettings = { short: true, tanween: true, sukun: false, shadda: false, scope: 'all' };

export function vowelEnabled(v: Vowel, s: VowelSettings): boolean {
  if (v === 'o') return s.sukun;
  if (v === 'an' || v === 'un' || v === 'in') return s.tanween;
  return s.short;
}

/** The vowels a learner may choose among under these settings. */
export function choosableVowels(s: VowelSettings): Vowel[] {
  return (['a', 'u', 'i', 'an', 'un', 'in', 'o'] as Vowel[]).filter((v) => vowelEnabled(v, s));
}

/** The index of a word's ending slot: its last letter that carries a vowel. */
export function endingIndex(word: Word): number {
  for (let k = word.slots.length - 1; k >= 0; k--) if (word.slots[k].vowel) return k;
  return -1;
}

export interface Ask {
  vowel: boolean;
  shadda: boolean;
}

/** What is asked of one slot: its vowel, its shadda, both or neither. */
export function askOf(word: Word, k: number, s: VowelSettings): Ask {
  if (s.scope === 'endings' && k !== endingIndex(word)) return { vowel: false, shadda: false };
  const ref = word.slots[k];
  return {
    vowel: ref.vowel !== null && vowelEnabled(ref.vowel, s),
    shadda: s.shadda && ref.shadda,
  };
}

export const isAsked = (a: Ask) => a.vowel || a.shadda;

/** The learner's marks for a sentence: one slot per reference slot, with what is not asked filled in. */
export function blankGuess(words: Word[], s: VowelSettings): Slot[][] {
  return words.map((w) =>
    w.slots.map((ref, k) => {
      const can = editable(w, k, s);
      // What is not asked is shown in place. A shadda that is asked is not,
      // and neither is one on any letter that could take one.
      return { letter: ref.letter, vowel: can.vowel ? null : ref.vowel, shadda: can.shadda ? false : ref.shadda };
    }),
  );
}

/**
 * Where the learner may put marks. A slot whose vowel is asked can also take
 * a shadda when shaddas are asked, so the place of a shadda is not given away.
 */
export function editable(word: Word, k: number, s: VowelSettings): Ask {
  const ask = askOf(word, k, s);
  return { vowel: ask.vowel, shadda: s.shadda && (ask.shadda || ask.vowel) };
}

export interface SlotResult {
  /** Something was asked here. */
  asked: boolean;
  ok: boolean;
}

/** Each slot right or wrong, and how many of the asked slots were right. */
export function grade(words: Word[], guess: Slot[][], s: VowelSettings): { slots: SlotResult[][]; right: number; total: number } {
  let right = 0;
  let total = 0;
  const slots = words.map((w, i) =>
    w.slots.map((ref, k) => {
      const can = editable(w, k, s);
      if (!can.vowel && !can.shadda) return { asked: false, ok: true };
      const g = guess[i]?.[k];
      const ok = (!can.vowel || g?.vowel === ref.vowel) && (!can.shadda || !!g?.shadda === ref.shadda);
      total++;
      if (ok) right++;
      return { asked: true, ok };
    }),
  );
  return { slots, right, total };
}

/** A slot as text: the letter with its shadda and vowel. */
export function renderSlot(slot: Pick<Slot, 'letter' | 'shadda' | 'vowel'>): string {
  return slot.letter + (slot.shadda ? SHADDA : '') + (slot.vowel ? VOWEL_MARK[slot.vowel] : '');
}

/** Letters that never join to the letter after them. */
const NON_JOINING_AFTER = new Set([...'اأإآٱدذرزوؤةء']);
const isArabicLetter = (ch: string) => /[ء-يٱ-ۓ]/.test(ch);

/** Does this letter join the next one, so a word split into spans must be stitched with a joiner. */
export function joinsNext(slots: Pick<Slot, 'letter'>[], k: number): boolean {
  const a = slots[k]?.letter;
  const b = slots[k + 1]?.letter;
  if (!a || !b || !isArabicLetter(a) || !isArabicLetter(b)) return false;
  return !NON_JOINING_AFTER.has(a) && b !== 'ء';
}

export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
