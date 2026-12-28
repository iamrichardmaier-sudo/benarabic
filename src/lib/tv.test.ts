import { describe, expect, it } from 'vitest';
import { answerRows, cleanCode, formatCode, linkUrl, metaLine, tvAction } from './tv';
import { createCard } from './spaced-repetition';

describe('tvAction', () => {
  it('maps the D-pad and the centre button', () => {
    expect(tvAction({ key: 'ArrowLeft', keyCode: 37 })).toBe('left');
    expect(tvAction({ key: 'ArrowRight', keyCode: 39 })).toBe('right');
    expect(tvAction({ key: 'ArrowUp', keyCode: 38 })).toBe('up');
    expect(tvAction({ key: 'ArrowDown', keyCode: 40 })).toBe('down');
    expect(tvAction({ key: 'Enter', keyCode: 13 })).toBe('select');
  });

  it('falls back to the keyCode when the key name is missing', () => {
    expect(tvAction({ key: 'Unidentified', keyCode: 23 })).toBe('select');
    expect(tvAction({ key: 'Unidentified', keyCode: 85 })).toBe('replay');
    expect(tvAction({ key: 'Unidentified', keyCode: 4 })).toBe('back');
  });

  it('treats play/pause as replay and ignores other keys', () => {
    expect(tvAction({ key: 'MediaPlayPause', keyCode: 179 })).toBe('replay');
    expect(tvAction({ key: 'a', keyCode: 65 })).toBeNull();
  });
});

describe('pairing codes', () => {
  it('shows a code in two halves and reads one back however it was typed', () => {
    expect(formatCode('abcdef')).toBe('ABC-DEF');
    expect(cleanCode(' abc-def ')).toBe('ABCDEF');
  });

  it('puts the code in the link the QR code opens', () => {
    expect(linkUrl('ABC-DEF')).toBe('https://waznarabic.com/tv/link?code=ABCDEF');
    expect(linkUrl()).toBe('https://waznarabic.com/tv/link');
  });
});

describe('answer side', () => {
  it('lists the other forms in order, without repeats or blanks', () => {
    const card = {
      ...createCard('كتب', 'to write'),
      wordVoweled: 'كَتَبَ',
      pastTense: 'كَتَبَ',
      presentTense: 'يَكْتُبُ',
      masdarForm: 'كِتابة',
      fushaPlural: ' ',
      companionForms: [{ form: 'كاتِب', label: 'Active participle' }, { form: 'يَكْتُبُ', label: 'dup' }],
    };
    expect(answerRows(card)).toEqual([
      { label: 'Present', value: 'يَكْتُبُ' },
      { label: 'Masdar', value: 'كِتابة' },
      { label: 'Active participle', value: 'كاتِب' },
    ]);
  });

  it('builds the meta line from what the card knows', () => {
    const card = { ...createCard('كتب'), root: 'ك ت ب', verbForm: 'I' as const, wordType: 'verb' as const };
    expect(metaLine(card)).toEqual({ root: 'ك ت ب', rest: 'Form I · verb' });
    expect(metaLine(createCard('x'))).toEqual({ root: null, rest: '' });
  });
});
