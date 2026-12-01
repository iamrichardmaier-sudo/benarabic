import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => { throw new Error('no table'); } } }));

import { gradeParticiple, isHardRoot, meaningChoices, participleItems } from './participle-drill';
import { createCard, type FlashCard } from './spaced-repetition';

const verb = (root: string, form: string, past: string, present: string): FlashCard => ({
  ...createCard(`w-${root}-${form}`, 'x'),
  wordType: 'verb', root, verbForm: form as FlashCard['verbForm'], pastTense: past, presentTense: present,
});

const deck = [
  verb('ك-ت-ب', 'I', 'كَتَبَ', 'يَكتُب'),
  verb('ع-ل-م', 'II', 'عَلَّمَ', 'يُعَلِّم'),
  verb('ق-و-ل', 'I', 'قالَ', 'يَقول'),
  verb('ر-م-ي', 'I', 'رَمى', 'يَرمي'),
  verb('ن-و-م', 'I', 'نامَ', 'يَنام'),
];

describe('participleItems', () => {
  it('gives each verb both participles with their English', () => {
    const items = participleItems(deck);
    const k = items.find((i) => i.root === 'ك-ت-ب')!;
    expect(k.active).toEqual({ ar: 'كاتِب', en: 'writer', exists: true });
    expect(k.passive.ar).toBe('مَكْتوب');
    expect(k.english).toBe('to write');
  });

  it('marks weak and hamza roots as hard', () => {
    expect(isHardRoot('ك-ت-ب')).toBe(false);
    expect(isHardRoot('ق-و-ل')).toBe(true);
    expect(isHardRoot('ر-م-ي')).toBe(true);
    expect(isHardRoot('ح-ب-ب')).toBe(true);
    expect(isHardRoot('أ-خ-ذ')).toBe(true);
  });

  it('knows a participle the language does not use', () => {
    const n = participleItems(deck).find((i) => i.root === 'ن-و-م')!;
    expect(n.passive.exists).toBe(false);
  });
});

describe('gradeParticiple', () => {
  it('forgives missing vowels when the letters decide it', () => {
    expect(gradeParticiple('كاتب', 'كاتِب', 'مَكْتوب').ok).toBe(true);
    expect(gradeParticiple('مكتوب', 'مَكْتوب', 'كاتِب').ok).toBe(true);
  });

  it('asks for the one vowel that tells active from passive', () => {
    expect(gradeParticiple('معلِّم', 'مُعَلِّم', 'مُعَلَّم').ok).toBe(true);
    const g = gradeParticiple('معلَّم', 'مُعَلِّم', 'مُعَلَّم');
    expect(g.ok).toBe(false);
    expect(g.note).toMatch(/kasra/);
  });

  it('wants the shadda, and says so', () => {
    const g = gradeParticiple('معلم', 'مُعَلِّم', 'مُعَلَّم');
    expect(g.ok).toBe(false);
    expect(g.note).toMatch(/shadda/);
  });

  it('takes رامي for رامٍ', () => {
    expect(gradeParticiple('رامي', 'رامٍ', 'مَرْمِيّ').ok).toBe(true);
  });
});

describe('meaningChoices', () => {
  it('offers four different meanings, one of them right', () => {
    const items = participleItems(deck);
    const k = items.find((i) => i.root === 'ك-ت-ب')!;
    const c = meaningChoices(k, 'active', items);
    expect(c).toContain('writer');
    expect(new Set(c).size).toBe(c.length);
    expect(c.length).toBe(4);
  });
});
