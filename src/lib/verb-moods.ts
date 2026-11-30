import type { PersonId } from './conjugation';
import { verbClass } from './conjugation';
import { buildVerbTable } from './verb-table';
import { normalizeArabicIgnoreShortVowels } from './arabic-normalize';

/**
 * The three moods of the present tense, and the sentences that drill them.
 *
 *   مرفوع (indicative)  — the ordinary form: يكتبُ، يكتبون، تكتبين
 *   منصوب (subjunctive) — after أنْ، لن، كي:   يكتبَ، يكتبوا، تكتبي
 *   مجزوم (jussive)     — after لم، لمّا، لا "don't": يكتبْ، يكتبوا، تكتبي
 *
 * In the five verbs (الأفعال الخمسة: يفعلان، تفعلان، يفعلون، تفعلون، تفعلين)
 * the subjunctive and jussive both drop the ن. The feminine plural (يكتبْنَ)
 * never changes. Weak verbs lose a letter in the jussive: يقولُ → يقلْ,
 * يمشي → يمشِ, يدعو → يدعُ, ينسى → ينسَ.
 */

export type Mood = 'indicative' | 'subjunctive' | 'jussive';

export const MOOD_NAME: Record<Mood, { ar: string; en: string }> = {
  indicative: { ar: 'مرفوع', en: 'indicative' },
  subjunctive: { ar: 'منصوب', en: 'subjunctive' },
  jussive: { ar: 'مجزوم', en: 'jussive' },
};

const DAMMA = 'ُ';
const FATHA = 'َ';
const KASRA = 'ِ';
const SUKUN = 'ْ';
const MARKS = /[ًٌٍَُِّْٰ]/;
const MARKS_G = /[ًٌٍَُِّْٰ]/g;

/** The persons whose present tense ends in ن that drops: the five verbs. */
export const FIVE_VERBS: PersonId[] = ['anti', 'antuma', 'huma_m', 'huma_f', 'antum', 'hum'];
const NOON_OF_WOMEN: PersonId[] = ['hunna', 'antunna'];

export type WeakKind = 'sound' | 'hollow' | 'defective' | 'other';

export function weakKind(root: string): WeakKind {
  const c = verbClass(root);
  if (c === 'sound' || c === 'hollow' || c === 'defective') return c;
  return 'other';
}

/** Strips the final run of short vowels, keeping a shadda. */
function bare(word: string): string {
  const m = word.match(/[ًٌٍَُِّْٰ]+$/);
  if (!m) return word;
  const keep = m[0].includes('ّ') ? 'ّ' : '';
  return word.slice(0, word.length - m[0].length) + keep;
}

/** Index of the last letter (not a mark) at or before i. */
function lastLetter(word: string, i = word.length - 1): number {
  while (i >= 0 && MARKS.test(word[i])) i--;
  return i;
}

/** Replaces the marks after the letter at index i with one vowel. */
function setVowelAfter(word: string, i: number, vowel: string): string {
  let j = i + 1;
  let shadda = '';
  while (j < word.length && MARKS.test(word[j])) {
    if (word[j] === 'ّ') shadda = 'ّ';
    j++;
  }
  return word.slice(0, i + 1) + shadda + vowel + word.slice(j);
}

/**
 * A present-tense form in the given mood, from its indicative.
 *
 * `indicative` is fully voweled, as the conjugation engine writes it
 * (يَكْتُبُ، يَكْتُبونَ، يَقولُ، يَمْشي، يَنْسى). `kind` is the verb's weakness,
 * which decides what the jussive drops.
 */
export function moodForm(indicative: string, person: PersonId, mood: Mood, kind: WeakKind): string {
  if (mood === 'indicative') return indicative;
  // The feminine plural's ن is part of the verb, not a mood ending.
  if (NOON_OF_WOMEN.includes(person)) return indicative;

  if (FIVE_VERBS.includes(person)) {
    // Drop the final ن with its vowel; after the plural و, write an alif.
    const w = indicative.replace(/ن[ًٌٍَُِّْٰ]*$/, '');
    const end = w[lastLetter(w)];
    return end === 'و' ? w + 'ا' : w;
  }

  // أنا، أنتَ، هو، هي، نحن: the ending is a short vowel, or a long one.
  const b = bare(indicative);
  const li = lastLetter(b);
  const last = b[li];
  const longEnd = last === 'و' || last === 'ي' || last === 'ى' || last === 'ا';

  if (mood === 'subjunctive') {
    if (last === 'ى' || last === 'ا') return b; // يَنْسى stays
    return b + FATHA; // يَكْتُبَ، يَدْعوَ، يَمْشيَ
  }

  // Jussive.
  if (longEnd && (kind === 'defective' || last === 'ى')) {
    const vowel = last === 'و' ? DAMMA : last === 'ي' ? KASRA : FATHA;
    const w = b.slice(0, li); // drop the long vowel
    return setVowelAfter(w, lastLetter(w), vowel);
  }
  if (kind === 'hollow') {
    // يَقولُ → يَقُلْ، يَنامُ → يَنَمْ، يَبيعُ → يَبِعْ: two consonants cannot
    // meet a sukun across a long vowel, so the long vowel goes, leaving its
    // short partner on the letter before.
    const before = lastLetter(b, li - 1); // the long vowel letter
    const ch = b[before];
    if (ch === 'و' || ch === 'ي' || ch === 'ا') {
      const vowel = ch === 'و' ? DAMMA : ch === 'ي' ? KASRA : FATHA;
      const head = b.slice(0, before);
      const tail = b.slice(before + 1).replace(MARKS_G, '');
      return setVowelAfter(head, lastLetter(head), vowel) + tail + SUKUN;
    }
  }
  return b + SUKUN;
}

/** Why a form looks the way it does, in one line, for the answer panel. */
export function formNote(person: PersonId, mood: Mood, kind: WeakKind): string {
  if (mood === 'indicative') {
    if (FIVE_VERBS.includes(person)) return 'Indicative: the ن stays.';
    return 'Indicative: the ordinary ending, a ḍamma (ـُ).';
  }
  if (NOON_OF_WOMEN.includes(person)) return 'The feminine plural (ـْنَ) never changes, in any mood.';
  if (FIVE_VERBS.includes(person)) {
    return person === 'antum' || person === 'hum'
      ? 'One of the five verbs: the ن drops, and an alif is written after the و.'
      : 'One of the five verbs: the ن drops.';
  }
  if (mood === 'subjunctive') {
    return kind === 'defective'
      ? 'Subjunctive: a fatḥa on a final و or ي; a final ى stays as it is.'
      : 'Subjunctive: the ending becomes a fatḥa (ـَ).';
  }
  if (kind === 'defective') return 'Jussive of a defective verb: the final long vowel drops, leaving its short vowel.';
  if (kind === 'hollow') return 'Jussive of a hollow verb: the long vowel in the middle drops before the sukun.';
  return 'Jussive: the ending becomes a sukun (ـْ).';
}

// -- The verbs -----------------------------------------------------------------

export interface MoodVerb {
  root: string;
  form: string;
  past: string;
  present: string;
  english: string;
  /** What follows the verb in every sentence: gender- and number-neutral. */
  complement: string;
}

export const MOOD_VERBS: MoodVerb[] = [
  // Sound
  { root: 'ك-ت-ب', form: 'I', past: 'كَتَبَ', present: 'يَكْتُبُ', english: 'to write', complement: 'الرِّسالةَ' },
  { root: 'د-ر-س', form: 'I', past: 'دَرَسَ', present: 'يَدْرُسُ', english: 'to study', complement: 'لِلامْتِحانِ' },
  { root: 'ذ-ه-ب', form: 'I', past: 'ذَهَبَ', present: 'يَذْهَبُ', english: 'to go', complement: 'إلى السّوقِ' },
  { root: 'ش-ر-ب', form: 'I', past: 'شَرِبَ', present: 'يَشْرَبُ', english: 'to drink', complement: 'القَهْوةَ' },
  { root: 'ل-ع-ب', form: 'I', past: 'لَعِبَ', present: 'يَلْعَبُ', english: 'to play', complement: 'كُرةَ القَدَمِ' },
  { root: 'ف-ه-م', form: 'I', past: 'فَهِمَ', present: 'يَفْهَمُ', english: 'to understand', complement: 'الدَّرْسَ' },
  { root: 'ر-ج-ع', form: 'I', past: 'رَجَعَ', present: 'يَرْجِعُ', english: 'to return', complement: 'إلى البَيْتِ' },
  { root: 'س-ف-ر', form: 'III', past: 'سافَرَ', present: 'يُسافِرُ', english: 'to travel', complement: 'إلى مِصْرَ' },
  { root: 'س-ع-د', form: 'III', past: 'ساعَدَ', present: 'يُساعِدُ', english: 'to help', complement: 'الجيرانَ' },
  { root: 'ع-م-ل', form: 'X', past: 'اِسْتَعْمَلَ', present: 'يَسْتَعْمِلُ', english: 'to use', complement: 'الحاسوبَ' },
  { root: 'ع-ل-م', form: 'V', past: 'تَعَلَّمَ', present: 'يَتَعَلَّمُ', english: 'to learn', complement: 'العَرَبيّةَ' },
  { root: 'ن-ظ-ر', form: 'VIII', past: 'اِنْتَظَرَ', present: 'يَنْتَظِرُ', english: 'to wait for', complement: 'الحافِلةَ' },
  { root: 'ن-ظ-ف', form: 'II', past: 'نَظَّفَ', present: 'يُنَظِّفُ', english: 'to clean', complement: 'المَطْبَخَ' },
  { root: 'ش-ه-د', form: 'III', past: 'شاهَدَ', present: 'يُشاهِدُ', english: 'to watch', complement: 'الفيلْمَ' },
  // Hollow
  { root: 'ق-و-ل', form: 'I', past: 'قالَ', present: 'يَقولُ', english: 'to say', complement: 'الحَقيقةَ' },
  { root: 'ز-و-ر', form: 'I', past: 'زارَ', present: 'يَزورُ', english: 'to visit', complement: 'المَتْحَفَ' },
  { root: 'ن-و-م', form: 'I', past: 'نامَ', present: 'يَنامُ', english: 'to sleep', complement: 'مُبَكِّرًا' },
  { root: 'ع-و-د', form: 'I', past: 'عادَ', present: 'يَعودُ', english: 'to come back', complement: 'إلى المَدينةِ' },
  { root: 'ب-ي-ع', form: 'I', past: 'باعَ', present: 'يَبيعُ', english: 'to sell', complement: 'السَّيّارةَ' },
  { root: 'خ-ي-ر', form: 'VIII', past: 'اِخْتارَ', present: 'يَخْتارُ', english: 'to choose', complement: 'هَديّةً' },
  // Defective
  { root: 'م-ش-ي', form: 'I', past: 'مَشى', present: 'يَمْشي', english: 'to walk', complement: 'في الحَديقةِ' },
  { root: 'د-ع-و', form: 'I', past: 'دَعا', present: 'يَدْعو', english: 'to invite', complement: 'الجيرانَ' },
  { root: 'ن-س-ي', form: 'I', past: 'نَسِيَ', present: 'يَنْسى', english: 'to forget', complement: 'المَوْعِدَ' },
  { root: 'ش-ر-ي', form: 'VIII', past: 'اِشْتَرى', present: 'يَشْتَري', english: 'to buy', complement: 'الخُبْزَ' },
  { root: 'ر-م-ي', form: 'I', past: 'رَمى', present: 'يَرْمي', english: 'to throw away', complement: 'القُمامةَ' },
];

/** The indicative of every person, from the conjugation engine. */
export function indicativeChart(v: Pick<MoodVerb, 'root' | 'form' | 'past' | 'present'>): Record<PersonId, string> | null {
  const t = buildVerbTable({ root: v.root, form: v.form, past: v.past, present: v.present });
  return t?.presentChart ?? null;
}

// -- The sentences ------------------------------------------------------------

/** How each person is named in a sentence, so the verb's person is never in doubt. */
const SUBJECT: Record<PersonId, string> = {
  ana: 'أَنا',
  anta: 'أَنْتَ يا أَحْمَدُ،',
  anti: 'أَنْتِ يا مَرْيَمُ،',
  huwa: 'أَخي',
  hiya: 'أُخْتي',
  antuma: 'أَنْتُما',
  huma_m: 'صَديقايَ',
  huma_f: 'أُخْتايَ',
  nahnu: 'نَحْنُ',
  antum: 'أَنْتُمْ',
  antunna: 'أَنْتُنَّ',
  hum: 'الطُّلّابُ',
  hunna: 'البَناتُ',
};

/** The same people after على (يجب على …). */
const ON: Record<PersonId, string> = {
  ana: 'عَلَيَّ',
  anta: 'عَلَيْكَ يا أَحْمَدُ',
  anti: 'عَلَيْكِ يا مَرْيَمُ',
  huwa: 'على أَخي',
  hiya: 'على أُخْتي',
  antuma: 'عَلَيْكُما',
  huma_m: 'على صَديقَيَّ',
  huma_f: 'على أُخْتَيَّ',
  nahnu: 'عَلَيْنا',
  antum: 'عَلَيْكُمْ',
  antunna: 'عَلَيْكُنَّ',
  hum: 'على الطُّلّابِ',
  hunna: 'على البَناتِ',
};

/** Who is spoken to, for لا "don't" (second persons only). */
const CALL: Partial<Record<PersonId, string>> = {
  anta: 'يا أَحْمَدُ،',
  anti: 'يا مَرْيَمُ،',
  antuma: 'يا وَلَدانِ،',
  antum: 'يا شَبابُ،',
  antunna: 'يا بَناتُ،',
};

export interface Frame {
  id: string;
  mood: Mood;
  /** The word that sets the mood, shown in the answer panel. */
  trigger: string;
  why: string;
  /** Persons this frame can take; all when absent. */
  persons?: PersonId[];
  /** Builds the sentence around the blank, given the person and the complement. */
  build: (person: PersonId, complement: string) => { before: string; after: string };
}

const SECOND: PersonId[] = ['anta', 'anti', 'antuma', 'antum', 'antunna'];

export const FRAMES: Frame[] = [
  // Subjunctive
  { id: 'lan', mood: 'subjunctive', trigger: 'لَنْ', why: 'لن ("will not") makes the verb منصوب (subjunctive).',
    build: (p, c) => ({ before: `${SUBJECT[p]} لَنْ`, after: `${c} غَدًا.` }) },
  { id: 'yajib-an', mood: 'subjunctive', trigger: 'أَنْ', why: 'أنْ makes the verb منصوب (subjunctive).',
    build: (p, c) => ({ before: `يَجِبُ ${ON[p]} أَنْ`, after: `${c}.` }) },
  { id: 'kay', mood: 'subjunctive', trigger: 'لِكَيْ', why: 'كي / لكي ("so that") makes the verb منصوب (subjunctive).',
    build: (p, c) => ({ before: `${SUBJECT[p]} بِحاجةٍ إلى الوَقْتِ لِكَيْ`, after: `${c}.` }) },
  // Jussive
  { id: 'lam', mood: 'jussive', trigger: 'لَمْ', why: 'لم ("did not") makes the verb مجزوم (jussive).',
    build: (p, c) => ({ before: `${SUBJECT[p]} لَمْ`, after: `${c} أَمْسِ.` }) },
  { id: 'lamma', mood: 'jussive', trigger: 'لَمّا', why: 'لمّا ("not yet") makes the verb مجزوم (jussive).',
    build: (p, c) => ({ before: `${SUBJECT[p]} لَمّا`, after: `${c} بَعْدُ.` }) },
  { id: 'la-nahiya', mood: 'jussive', trigger: 'لا (لا الناهية)', persons: SECOND,
    why: 'لا meaning "don\'t!" (لا الناهية) makes the verb مجزوم (jussive).',
    build: (p, c) => ({ before: `${CALL[p]} لا`, after: `${c}!` }) },
  // Indicative
  { id: 'daily', mood: 'indicative', trigger: '—', why: 'Nothing before the verb changes it, so it stays مرفوع (indicative).',
    build: (p, c) => ({ before: `${SUBJECT[p]}`, after: `${c} كُلَّ يَوْمٍ.` }) },
  { id: 'sawfa', mood: 'indicative', trigger: 'سَوْفَ', why: 'سوف / سـ (future) does not change the verb: it stays مرفوع (indicative).',
    build: (p, c) => ({ before: `${SUBJECT[p]} سَوْفَ`, after: `${c} غَدًا.` }) },
  { id: 'la-nafiya', mood: 'indicative', trigger: 'لا (لا النافية)', why: 'لا meaning "does not" (لا النافية) does not change the verb: it stays مرفوع (indicative). Only لا meaning "don\'t!" makes it jussive.',
    build: (p, c) => ({ before: `${SUBJECT[p]} لا`, after: `${c} أَبَدًا.` }) },
];

export interface MoodQuestion {
  verb: MoodVerb;
  person: PersonId;
  frame: Frame;
  before: string;
  after: string;
  answer: string;
  indicative: string;
  kind: WeakKind;
}

export interface QuestionOptions {
  verbs: MoodVerb[];
  moods: Mood[];
  /** Share of questions on the five verbs (the ن-dropping persons). */
  fiveVerbShare?: number;
  /**
   * Short vowels are not graded. Then I/you/he/she/we of a sound verb look the
   * same in all three moods (يكتب), so those are skipped: they would test
   * nothing.
   */
  lettersOnly?: boolean;
  random?: () => number;
}

const OTHERS: PersonId[] = ['ana', 'anta', 'huwa', 'hiya', 'nahnu', 'hunna', 'antunna'];

export function makeQuestion(opts: QuestionOptions): MoodQuestion | null {
  const rnd = opts.random ?? Math.random;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const share = opts.fiveVerbShare ?? 0.7;
  const frames = FRAMES.filter((f) => opts.moods.includes(f.mood));
  if (!frames.length || !opts.verbs.length) return null;
  for (let tries = 0; tries < 20; tries++) {
    const verb = pick(opts.verbs);
    const chart = indicativeChart(verb);
    if (!chart) continue;
    const pool = rnd() < share ? FIVE_VERBS : OTHERS;
    const person = pick(pool);
    const usable = frames.filter((f) => !f.persons || f.persons.includes(person));
    if (!usable.length) continue;
    const frame = pick(usable);
    const kind = weakKind(verb.root);
    if (opts.lettersOnly && kind === 'sound' && !FIVE_VERBS.includes(person) && !NOON_OF_WOMEN.includes(person)) continue;
    const indicative = chart[person];
    const answer = moodForm(indicative, person, frame.mood, kind);
    const { before, after } = frame.build(person, verb.complement);
    return { verb, person, frame, before, after, answer, indicative, kind };
  }
  return null;
}

/**
 * A wrong answer, explained: what the learner did to the ن or the weak letter,
 * when that is what went wrong. Null when there is nothing more specific to say.
 */
export function diagnose(typed: string, q: MoodQuestion): string | null {
  const n = normalizeArabicIgnoreShortVowels;
  const t = n(typed);
  const want = n(q.answer);
  const ind = n(q.indicative);
  if (!t || t === want) return null;
  if (FIVE_VERBS.includes(q.person)) {
    if (q.frame.mood !== 'indicative' && t === ind) return `${q.frame.trigger} drops the ن: ${q.answer}.`;
    if (q.frame.mood === 'indicative' && t.endsWith('ن') === false && want.endsWith('ن')) return `Nothing here drops the ن: ${q.answer}.`;
    if (t + 'ا' === want) return `After the plural و, write an alif: ${q.answer}.`;
  }
  if (NOON_OF_WOMEN.includes(q.person) && t !== want) return `The feminine plural never changes: ${q.answer}.`;
  if (q.frame.mood === 'jussive' && t === ind && q.kind !== 'sound') {
    return q.kind === 'hollow' ? `The jussive drops the long vowel in the middle: ${q.answer}.` : `The jussive drops the final long vowel: ${q.answer}.`;
  }
  if (q.frame.mood !== 'jussive' && t === want.replace(/[وي]$/, '') && q.kind === 'defective') {
    return `Only the jussive drops the final letter: ${q.answer}.`;
  }
  return null;
}
