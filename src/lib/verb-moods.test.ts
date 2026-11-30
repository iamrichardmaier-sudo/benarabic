import { describe, expect, it } from 'vitest';
import { FRAMES, MOOD_VERBS, diagnose, indicativeChart, makeQuestion, moodForm, type MoodQuestion } from './verb-moods';

const forms = (past: string, person: Parameters<typeof moodForm>[1]) => {
  const v = MOOD_VERBS.find((x) => x.past === past)!;
  const chart = indicativeChart(v)!;
  const kind = v.root === 'ق-و-ل' || v.root === 'ن-و-م' ? 'hollow' : ['م-ش-ي', 'د-ع-و', 'ن-س-ي'].includes(v.root) ? 'defective' : 'sound';
  return (['indicative', 'subjunctive', 'jussive'] as const).map((m) => moodForm(chart[person], person, m, kind));
};

describe('moodForm', () => {
  it('drops the ن of the five verbs in the subjunctive and jussive, with an alif after و', () => {
    expect(forms('كَتَبَ', 'hum')).toEqual(['يَكْتُبونَ', 'يَكْتُبوا', 'يَكْتُبوا']);
    expect(forms('كَتَبَ', 'anti')).toEqual(['تَكْتُبينَ', 'تَكْتُبي', 'تَكْتُبي']);
    expect(forms('كَتَبَ', 'huma_m')).toEqual(['يَكْتُبانِ', 'يَكْتُبا', 'يَكْتُبا']);
  });

  it('changes only the final vowel of the other persons', () => {
    expect(forms('كَتَبَ', 'huwa')).toEqual(['يَكْتُبُ', 'يَكْتُبَ', 'يَكْتُبْ']);
  });

  it('never changes the feminine plural', () => {
    expect(forms('كَتَبَ', 'hunna')).toEqual(['يَكْتُبْنَ', 'يَكْتُبْنَ', 'يَكْتُبْنَ']);
  });

  it('shortens a hollow verb in the jussive', () => {
    expect(forms('قالَ', 'huwa')).toEqual(['يَقولُ', 'يَقولَ', 'يَقُلْ']);
    expect(forms('نامَ', 'ana')).toEqual(['أَنامُ', 'أَنامَ', 'أَنَمْ']);
    expect(forms('قالَ', 'hum')[2]).toBe('يَقولوا');
  });

  it('drops the final letter of a defective verb in the jussive only', () => {
    expect(forms('مَشى', 'huwa')).toEqual(['يَمْشي', 'يَمْشيَ', 'يَمْشِ']);
    expect(forms('دَعا', 'huwa')).toEqual(['يَدْعو', 'يَدْعوَ', 'يَدْعُ']);
    expect(forms('نَسِيَ', 'huwa')).toEqual(['يَنْسى', 'يَنْسى', 'يَنْسَ']);
    expect(forms('نَسِيَ', 'hum')[1]).toBe('يَنْسَوْا');
  });
});

describe('the questions', () => {
  it('gives every verb a full chart', () => {
    for (const v of MOOD_VERBS) expect(indicativeChart(v), v.past).not.toBeNull();
  });

  it('only uses "don\'t" لا with someone being spoken to', () => {
    for (let i = 0; i < 300; i++) {
      const q = makeQuestion({ verbs: MOOD_VERBS, moods: ['jussive'] })!;
      if (q.frame.id === 'la-nahiya') expect(['anta', 'anti', 'antuma', 'antum', 'antunna']).toContain(q.person);
    }
  });

  it('keeps to the chosen moods, and mostly to the five verbs', () => {
    let five = 0;
    for (let i = 0; i < 400; i++) {
      const q = makeQuestion({ verbs: MOOD_VERBS, moods: ['subjunctive'] })!;
      expect(q.frame.mood).toBe('subjunctive');
      if (['anti', 'antuma', 'huma_m', 'huma_f', 'antum', 'hum'].includes(q.person)) five++;
    }
    expect(five / 400).toBeGreaterThan(0.55);
  });

  it('skips sound-verb forms that only differ in a short vowel when vowels are not graded', () => {
    for (let i = 0; i < 300; i++) {
      const q = makeQuestion({ verbs: MOOD_VERBS, moods: ['subjunctive', 'jussive'], lettersOnly: true })!;
      if (q.kind === 'sound') expect(['anti', 'antuma', 'huma_m', 'huma_f', 'antum', 'hum', 'hunna', 'antunna']).toContain(q.person);
    }
  });

  it('has a frame of every mood', () => {
    expect(new Set(FRAMES.map((f) => f.mood))).toEqual(new Set(['indicative', 'subjunctive', 'jussive']));
  });
});

describe('diagnose', () => {
  const q = (past: string, person: MoodQuestion['person'], frameId: string): MoodQuestion => {
    const verb = MOOD_VERBS.find((x) => x.past === past)!;
    const frame = FRAMES.find((f) => f.id === frameId)!;
    const indicative = indicativeChart(verb)![person];
    const kind = past === 'قالَ' ? 'hollow' : 'sound';
    return { verb, person, frame, before: '', after: '', indicative, kind, answer: moodForm(indicative, person, frame.mood, kind) };
  };

  it('says the ن drops when it was kept', () => {
    expect(diagnose('يكتبون', q('كَتَبَ', 'hum', 'lam'))).toMatch(/drops the ن/);
  });

  it('says the ن stays when it was dropped', () => {
    expect(diagnose('يكتبوا', q('كَتَبَ', 'hum', 'sawfa'))).toMatch(/Nothing here drops the ن/);
  });

  it('asks for the alif after و', () => {
    expect(diagnose('يكتبو', q('كَتَبَ', 'hum', 'lan'))).toMatch(/alif/);
  });

  it('points at the hollow jussive', () => {
    expect(diagnose('يقول', q('قالَ', 'huwa', 'lam'))).toMatch(/long vowel/);
  });
});
