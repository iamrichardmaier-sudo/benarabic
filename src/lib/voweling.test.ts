import { describe, it, expect } from 'vitest';
import { blankGuess, endingIndex, grade, isVoweled, joinsNext, parseSentence, parseWord, renderSlot, type VowelSettings } from './voweling';

const all: VowelSettings = { short: true, tanween: true, sukun: true, shadda: true, scope: 'all' };

describe('voweling', () => {
  it('reads letters and their marks, shadda in either order', () => {
    const w = parseWord('المُعَلِّمُ،');
    expect(w.trail).toBe('،');
    expect(w.slots.map((s) => s.letter).join('')).toBe('المعلم');
    expect(w.slots[4]).toEqual({ letter: 'ل', shadda: true, vowel: 'i' });
    expect(parseWord('\u0645\u064F\u0639\u064E\u0644\u0650\u0651\u0645\u064C').slots[2]).toEqual({ letter: 'ل', shadda: true, vowel: 'i' });
  });

  it('puts tanween fatha on the letter before its alif, however it was written', () => {
    expect(parseWord('مُبَكِّراً').slots.slice(-2)).toEqual([{ letter: 'ر', shadda: false, vowel: 'an' }, { letter: 'ا', shadda: false, vowel: null }]);
    expect(parseWord('مُبَكِّرًا').slots.slice(-2)).toEqual([{ letter: 'ر', shadda: false, vowel: 'an' }, { letter: 'ا', shadda: false, vowel: null }]);
  });

  it('finds the ending', () => {
    const w = parseWord('مُبَكِّرًا');
    expect(endingIndex(w)).toBe(3);
  });

  it('grades only what is asked and shows the rest', () => {
    const words = parseSentence('ذَهَبَ الوَلَدُ إلى المَدْرَسَةِ.');
    const endings: VowelSettings = { short: true, tanween: true, sukun: false, shadda: false, scope: 'endings' };
    const g = blankGuess(words, endings);
    // Interior marks are given; the ending is blank.
    expect(renderSlot(g[1][2])).toBe('وَ');
    expect(g[1][4].vowel).toBeNull();
    g[0][2].vowel = 'a';
    g[1][4].vowel = 'a'; // wrong: الولدُ
    g[3][6].vowel = 'i';
    const r = grade(words, g, endings);
    expect(r.total).toBe(3); // إلى carries no vowel
    expect(r.right).toBe(2);
    expect(r.slots[1][4].ok).toBe(false);
  });

  it('asks for the shadda without showing where it goes', () => {
    const words = parseSentence('عَلَّمَ');
    const g = blankGuess(words, all);
    expect(g[0].every((s) => !s.shadda && !s.vowel)).toBe(true);
    g[0][0].vowel = 'a'; g[0][1].vowel = 'a'; g[0][2].vowel = 'a';
    expect(grade(words, g, all).right).toBe(2);
    g[0][1].shadda = true;
    expect(grade(words, g, all).right).toBe(3);
  });

  it('knows which letters join the next', () => {
    const s = parseWord('دَرَسَ').slots;
    expect(joinsNext(s, 0)).toBe(false);
    expect(joinsNext(s, 1)).toBe(false);
    expect(joinsNext(parseWord('كَتَبَ').slots, 0)).toBe(true);
  });

  it('tells a voweled sentence from a bare one', () => {
    expect(isVoweled('فَتَحَ النّافِذَةَ لِيَدْخُلَ الهَواءُ.')).toBe(true);
    expect(isVoweled('فتح النافذة ليدخل الهواء')).toBe(false);
  });
});
