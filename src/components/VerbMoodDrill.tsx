import Say from '@/components/Say';
import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import BackButton from '@/components/BackButton';
import { normalizeArabicIgnoreShortVowels, normalizeArabicKeepVowels } from '@/lib/arabic-normalize';
import { useDrillKeyboard } from '@/hooks/useDrillKeyboard';
import {
  MOOD_NAME, MOOD_VERBS, diagnose, formNote, makeQuestion, weakKind,
  type Mood, type MoodQuestion,
} from '@/lib/verb-moods';
import { PRONOUN } from '@/lib/verb-table';

interface VerbMoodDrillProps {
  onBack: () => void;
}

type VerbSet = 'all' | 'weak';
type Phase = 'setup' | 'drill' | 'done';

const SESSION = 20;
const PREFS_KEY = 'arabic-flashcards-mood-drill';

interface Prefs {
  verbSet: VerbSet;
  moods: Mood[];
  checkVowels: boolean;
}

const DEFAULT_PREFS: Prefs = { verbSet: 'all', moods: ['indicative', 'subjunctive', 'jussive'], checkVowels: false };

function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    const moods = Array.isArray(p.moods) ? p.moods.filter((m): m is Mood => m in MOOD_NAME) : DEFAULT_PREFS.moods;
    return {
      verbSet: p.verbSet === 'weak' ? 'weak' : 'all',
      moods: moods.length ? moods : DEFAULT_PREFS.moods,
      checkVowels: p.checkVowels === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* preference just won't persist */
  }
}

const WEAK_VERBS = MOOD_VERBS.filter((v) => {
  const k = weakKind(v.root);
  return k === 'hollow' || k === 'defective';
});

/**
 * Indicative, subjunctive and jussive endings in sentences: the learner types
 * the verb as the sentence needs it, and sees why — above all, when the ن drops.
 */
const VerbMoodDrill = ({ onBack }: VerbMoodDrillProps) => {
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [phase, setPhase] = useState<Phase>('setup');
  const [question, setQuestion] = useState<MoodQuestion | null>(null);
  const [count, setCount] = useState(0);
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<'correct' | 'incorrect' | null>(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const update = (next: Partial<Prefs>) => {
    const p = { ...prefs, ...next };
    setPrefs(p);
    savePrefs(p);
  };

  const nextQuestion = () =>
    makeQuestion({
      verbs: prefs.verbSet === 'weak' ? WEAK_VERBS : MOOD_VERBS,
      moods: prefs.moods,
      lettersOnly: !prefs.checkVowels,
    });

  useEffect(() => {
    setInput('');
    setFeedback(null);
    inputRef.current?.focus();
  }, [question]);

  const start = () => {
    setScore({ correct: 0, total: 0 });
    setCount(1);
    setQuestion(nextQuestion());
    setPhase('drill');
  };

  const normalize = prefs.checkVowels ? normalizeArabicKeepVowels : normalizeArabicIgnoreShortVowels;

  const handleSubmit = () => {
    if (!question || !input.trim() || feedback) return;
    const ok = normalize(input) === normalize(question.answer);
    setFeedback(ok ? 'correct' : 'incorrect');
    setScore((s) => ({ correct: s.correct + (ok ? 1 : 0), total: s.total + 1 }));
  };

  const handleNext = () => {
    if (count >= SESSION) {
      setPhase('done');
      return;
    }
    setCount((c) => c + 1);
    setQuestion(nextQuestion());
  };

  const handleOverride = () => {
    if (feedback !== 'incorrect') return;
    setFeedback('correct');
    setScore((s) => ({ ...s, correct: s.correct + 1 }));
  };

  useDrillKeyboard({
    canSubmit: phase === 'drill' && !!input.trim() && !feedback,
    hasFeedback: phase === 'drill' && !!feedback,
    isWrong: phase === 'drill' && feedback === 'incorrect',
    onSubmit: handleSubmit,
    onOverride: handleOverride,
    onNext: handleNext,
  });

  if (phase === 'setup') {
    const toggleMood = (m: Mood) => {
      const has = prefs.moods.includes(m);
      const moods = has ? prefs.moods.filter((x) => x !== m) : [...prefs.moods, m];
      update({ moods });
    };
    return (
      <div className="space-y-4">
        <BackButton label="Learn" onClick={onBack} />
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-foreground">Verb endings</h2>
          <p className="text-sm text-muted-foreground">
            Type the verb as the sentence needs it: مرفوع (indicative), منصوب (subjunctive) or مجزوم (jussive).
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-2 text-sm">
          <p className="font-medium text-foreground">The rules in one table</p>
          <table className="w-full text-center" dir="rtl">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="py-1 font-normal">بعد</th>
                <th className="py-1 font-normal">هو</th>
                <th className="py-1 font-normal">هم</th>
                <th className="py-1 font-normal">أنتِ</th>
              </tr>
            </thead>
            <tbody className="font-arabic text-base">
              <tr className="border-t border-border/60"><td className="py-1 text-xs font-sans text-muted-foreground" dir="ltr">— / سوف / لا "not"</td><td>يَكْتُبُ</td><td>يَكْتُبونَ</td><td>تَكْتُبينَ</td></tr>
              <tr className="border-t border-border/60"><td className="py-1 text-xs font-sans text-muted-foreground" dir="ltr">أنْ / لن / كي</td><td>يَكْتُبَ</td><td>يَكْتُبوا</td><td>تَكْتُبي</td></tr>
              <tr className="border-t border-border/60"><td className="py-1 text-xs font-sans text-muted-foreground" dir="ltr">لم / لمّا / لا "don't"</td><td>يَكْتُبْ</td><td>يَكْتُبوا</td><td>تَكْتُبي</td></tr>
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            The ن drops in the five verbs (يفعلان، تفعلان، يفعلون، تفعلون، تفعلين) in both منصوب and مجزوم.
            The feminine plural (يكتبْنَ) never changes. In the jussive, weak verbs lose a letter: يَقُلْ، يَمْشِ، يَدْعُ، يَنْسَ.
          </p>
        </div>

        <section className="space-y-2" aria-label="Verbs">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Verbs</h3>
          <div className="rounded-2xl border border-border bg-card overflow-hidden divide-y divide-border/60">
            {([['all', 'All verbs', 'Sound, hollow (قال، نام، باع) and defective (مشى، دعا، نسي)'],
               ['weak', 'Hollow & defective only', 'Just the verbs that lose a letter in the jussive']] as const).map(([id, label, hint]) => (
              <label key={id} className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
                <input type="radio" name="verb-set" aria-label={label} checked={prefs.verbSet === id} onChange={() => update({ verbSet: id })}
                  className="w-4 h-4 mt-0.5 accent-primary cursor-pointer" />
                <span className="flex-1">
                  <span className="block font-medium text-foreground">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="space-y-2" aria-label="Moods">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Moods</h3>
          <div className="rounded-2xl border border-border bg-card overflow-hidden divide-y divide-border/60">
            {(['indicative', 'subjunctive', 'jussive'] as Mood[]).map((m) => (
              <label key={m} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
                <input type="checkbox" aria-label={MOOD_NAME[m].en} checked={prefs.moods.includes(m)} onChange={() => toggleMood(m)}
                  className="w-4 h-4 accent-primary cursor-pointer" />
                <span className="flex-1 font-medium text-foreground">
                  {MOOD_NAME[m].en} <span className="font-arabic text-muted-foreground">{MOOD_NAME[m].ar}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <label className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
          <input type="checkbox" checked={!prefs.checkVowels} onChange={() => update({ checkVowels: !prefs.checkVowels })}
            className="w-4 h-4 mt-0.5 accent-primary cursor-pointer" />
          <span className="flex-1">
            <span className="block font-medium text-foreground">Don't check short vowels</span>
            <span className="block text-xs text-muted-foreground">
              Grade the letters only: the ن, the alif after و, and the letters weak verbs drop. Untick to grade ـُ / ـَ / ـْ too
              (then I / you / he / she / we of regular verbs are drilled as well).
            </span>
          </span>
        </label>

        <button
          onClick={start}
          disabled={prefs.moods.length === 0}
          className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold transition-all active:scale-95 disabled:opacity-40"
        >
          Start ({SESSION} sentences)
        </button>
      </div>
    );
  }

  if (phase === 'done' || !question) {
    return (
      <div className="space-y-4">
        <BackButton label="Learn" onClick={onBack} />
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <h3 className="text-xl font-bold text-foreground">Drill complete!</h3>
          <p className="text-3xl font-bold text-primary">{score.correct} / {score.total}</p>
          <div className="flex gap-3 pt-2">
            <button onClick={start} className="flex-1 py-2.5 rounded-xl bg-secondary text-secondary-foreground font-medium transition-all active:scale-95">
              Again
            </button>
            <button onClick={() => setPhase('setup')} className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium transition-all active:scale-95">
              Settings
            </button>
          </div>
        </div>
      </div>
    );
  }

  const q = question;
  const hint = feedback === 'incorrect' ? diagnose(input, q) : null;
  const full = `${q.before} ${q.answer} ${q.after}`.replace(/\s+/g, ' ');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <BackButton label="Settings" onClick={() => setPhase('setup')} />
        <span className="text-sm text-muted-foreground">{count} / {SESSION} · {score.correct} correct</span>
      </div>
      <div className="w-full bg-muted rounded-full h-1.5">
        <div className="bg-primary h-1.5 rounded-full transition-all duration-300" style={{ width: `${((count - 1) / SESSION) * 100}%` }} />
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground text-center">Type the verb as the sentence needs it</p>
        <div className="flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-2 font-arabic text-2xl text-foreground" dir="rtl">
          <span>{q.before}</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!!feedback}
            dir="rtl"
            autoFocus
            aria-label="The verb"
            className={`inline-block w-32 text-center font-arabic text-2xl rounded-lg border-b-2 bg-transparent px-1 pb-0.5 focus:outline-none transition-colors ${
              feedback === 'correct'
                ? 'border-success text-success'
                : feedback === 'incorrect'
                  ? 'border-destructive text-destructive'
                  : 'border-border focus:border-primary'
            }`}
          />
          <span>{q.after}</span>
        </div>
        <p className="text-sm text-muted-foreground text-center">
          <span className="font-arabic text-base text-foreground">{q.verb.past}</span> — {q.verb.english}
          <span className="mx-1.5">·</span>
          <span className="font-arabic text-base">{PRONOUN[q.person]}</span>
        </p>
      </div>

      {feedback && (
        <div className="rounded-xl bg-muted/50 p-3 space-y-1.5 text-center">
          <div className="flex items-center justify-center gap-2" dir="rtl">
            {feedback === 'correct' ? <Check className="w-5 h-5 text-success flex-shrink-0" /> : <X className="w-5 h-5 text-destructive flex-shrink-0" />}
            <p className="font-arabic text-lg text-foreground">
              <Say text={full} icon>
                {q.before} <span className="text-success font-bold">{q.answer}</span> {q.after}
              </Say>
            </p>
          </div>
          <p className="text-sm text-foreground" data-testid="mood-why">
            <span className="font-semibold">{MOOD_NAME[q.frame.mood].en} ({MOOD_NAME[q.frame.mood].ar}).</span> {q.frame.why}
          </p>
          <p className="text-xs text-muted-foreground">
            {formNote(q.person, q.frame.mood, q.kind)}{' '}
            {q.frame.mood !== 'indicative' && <>Indicative: <span className="font-arabic text-sm">{q.indicative}</span>.</>}
          </p>
          {hint && <p className="text-xs font-semibold text-destructive" data-testid="mood-hint">{hint}</p>}
          {feedback === 'incorrect' && (
            <p className="text-xs text-muted-foreground pt-1">
              Close enough? Press <kbd className="font-sans">Space</kbd> to accept it, or <kbd className="font-sans">Enter</kbd> to move on.
            </p>
          )}
        </div>
      )}

      {!feedback ? (
        <button onClick={handleSubmit} disabled={!input.trim()}
          className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-medium transition-all active:scale-95 disabled:opacity-40">
          Check
        </button>
      ) : (
        <button onClick={handleNext} className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-medium transition-all active:scale-95">
          {count >= SESSION ? 'Finish' : 'Next →'}
        </button>
      )}
    </div>
  );
};

export default VerbMoodDrill;
