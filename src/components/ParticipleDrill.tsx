import Say from '@/components/Say';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import BackButton from '@/components/BackButton';
import type { FlashCard } from '@/lib/spaced-repetition';
import type { DeckMembership } from '@/lib/relearn';
import { sortChapterLabels } from '@/lib/chapter-sort';
import { FORMS, gradeParticiple, meaningChoices, participleItems, type ParticipleItem } from '@/lib/participle-drill';

interface ParticipleDrillProps {
  cards: FlashCard[];
  decks?: DeckMembership[] | null;
  onBack: () => void;
}

type Level = 'easy' | 'both' | 'hard';
type Which = 'active' | 'passive';
type Step = 'form' | 'type' | 'mean-active' | 'mean-passive' | 'summary';

const SESSION = 10;
const PREFS_KEY = 'arabic-flashcards-participle-drill';

interface Prefs {
  level: Level;
  realOnly: boolean;
  decks: string[] | null;
}

function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    return {
      level: p.level === 'easy' || p.level === 'hard' ? p.level : 'both',
      realOnly: p.realOnly === true,
      decks: Array.isArray(p.decks) && p.decks.length ? p.decks.filter((d) => typeof d === 'string') : null,
    };
  } catch {
    return { level: 'both', realOnly: false, decks: null };
  }
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const inDeck = (item: ParticipleItem, deck: DeckMembership) => item.wordIds.some((w) => deck.wordIds.has(w));
const LABEL: Record<Which, string> = { active: 'Active participle', passive: 'Passive participle' };

/**
 * Active and passive participles, one verb at a time: say which form the verb
 * is, type both participles, then pick what each one means.
 */
const ParticipleDrill = ({ cards, decks = null, onBack }: ParticipleDrillProps) => {
  const all = useMemo(() => participleItems(cards), [cards]);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const update = (next: Partial<Prefs>) => {
    const p = { ...prefs, ...next };
    setPrefs(p);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    } catch {
      /* preference just won't persist */
    }
  };

  // Decks that hold at least one drillable verb, in chapter order.
  const verbDecks = useMemo(() => {
    const withVerbs = (decks ?? []).map((deck) => ({ deck, count: all.filter((i) => inDeck(i, deck)).length })).filter((d) => d.count > 0);
    const order = sortChapterLabels([...new Set(withVerbs.map((d) => d.deck.title))]);
    return withVerbs.sort((a, b) => order.indexOf(a.deck.title) - order.indexOf(b.deck.title));
  }, [decks, all]);
  const activeDecks = useMemo(() => {
    if (!prefs.decks) return null;
    const live = verbDecks.filter((d) => prefs.decks!.includes(d.deck.id)).map((d) => d.deck);
    return live.length ? live : null;
  }, [prefs.decks, verbDecks]);

  const pool = useMemo(
    () =>
      all.filter((i) => {
        if (activeDecks && !activeDecks.some((d) => inDeck(i, d))) return false;
        if (prefs.level === 'easy' && i.hard) return false;
        if (prefs.level === 'hard' && !i.hard) return false;
        if (prefs.realOnly && !i.active.exists && !i.passive.exists) return false;
        return true;
      }),
    [all, activeDecks, prefs.level, prefs.realOnly],
  );
  const counts = useMemo(() => {
    const scoped = activeDecks ? all.filter((i) => activeDecks.some((d) => inDeck(i, d))) : all;
    return { easy: scoped.filter((i) => !i.hard).length, hard: scoped.filter((i) => i.hard).length, both: scoped.length };
  }, [all, activeDecks]);

  const [phase, setPhase] = useState<'setup' | 'drill' | 'done'>('setup');
  const [queue, setQueue] = useState<ParticipleItem[]>([]);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>('form');
  const [pickedForm, setPickedForm] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<Which, string>>({ active: '', passive: '' });
  const [graded, setGraded] = useState<Record<Which, { ok: boolean; note?: string }> | null>(null);
  const [picked, setPicked] = useState<Partial<Record<Which, string>>>({});
  const [score, setScore] = useState({ right: 0, total: 0 });
  const firstInput = useRef<HTMLInputElement>(null);

  const item = queue[index];
  /** The participles this verb is asked about: both, or only the real ones. */
  const asked: Which[] = useMemo(
    () => (!item ? [] : (['active', 'passive'] as Which[]).filter((w) => !prefs.realOnly || item[w].exists)),
    [item, prefs.realOnly],
  );
  const choices = useMemo(() => {
    if (!item) return { active: [], passive: [] };
    return { active: meaningChoices(item, 'active', all), passive: meaningChoices(item, 'passive', all) };
  }, [item, all]);

  const tally = (ok: boolean) => setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));

  const start = () => {
    setQueue(shuffle(pool).slice(0, SESSION));
    setIndex(0);
    setScore({ right: 0, total: 0 });
    resetVerb();
    setPhase('drill');
  };

  const resetVerb = () => {
    setStep('form');
    setPickedForm(null);
    setTyped({ active: '', passive: '' });
    setGraded(null);
    setPicked({});
  };

  const chooseForm = (f: string) => {
    if (!item || pickedForm) return;
    setPickedForm(f);
    tally(f === item.form);
  };

  const checkTyping = () => {
    if (!item || graded || asked.some((w) => !typed[w].trim())) return;
    const g = {} as Record<Which, { ok: boolean; note?: string }>;
    for (const w of asked) {
      const other = w === 'active' ? item.passive.ar : item.active.ar;
      g[w] = gradeParticiple(typed[w], item[w].ar, other);
      tally(g[w].ok);
    }
    setGraded(g);
  };

  const chooseMeaning = (w: Which, m: string) => {
    if (!item || picked[w]) return;
    setPicked((p) => ({ ...p, [w]: m }));
    tally(m === item[w].en);
  };

  /** The step after this one, skipping participles that are not asked. */
  const advance = () => {
    if (step === 'form' && pickedForm) {
      setStep('type');
    } else if (step === 'type' && graded) {
      setStep(asked.includes('active') ? 'mean-active' : 'mean-passive');
    } else if (step === 'mean-active' && picked.active) {
      setStep(asked.includes('passive') ? 'mean-passive' : 'summary');
    } else if (step === 'mean-passive' && picked.passive) {
      setStep('summary');
    } else if (step === 'summary') {
      if (index + 1 >= queue.length) setPhase('done');
      else {
        setIndex((i) => i + 1);
        resetVerb();
      }
    }
  };

  useEffect(() => {
    if (step === 'type') firstInput.current?.focus();
  }, [step, index]);

  // Enter moves on (or checks the typing); 1–4 pick a meaning.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (phase !== 'drill' || !item) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (step === 'type' && !graded) checkTyping();
      else advance();
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && (step === 'mean-active' || step === 'mean-passive')) {
      const w: Which = step === 'mean-active' ? 'active' : 'passive';
      const m = choices[w][n - 1];
      if (m) chooseMeaning(w, m);
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // -- Setup -------------------------------------------------------------------

  if (phase === 'setup') {
    const toggleDeck = (id: string) => {
      const cur = new Set(activeDecks ? activeDecks.map((d) => d.id) : []);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      update({ decks: cur.size ? [...cur] : null });
    };
    return (
      <div className="space-y-4">
        <BackButton label="Learn" onClick={onBack} />
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-foreground">Participles</h2>
          <p className="text-sm text-muted-foreground">
            For each verb: pick its form, type its active and passive participle, then choose what each one means.
          </p>
        </div>

        {all.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No verbs with participles on your cards yet.
          </div>
        ) : (
          <>
            <section className="space-y-2" aria-label="Which verbs">
              <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Which verbs</h3>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {([['easy', 'Easier', 'Regular roots', counts.easy], ['both', 'Both', 'Everything', counts.both], ['hard', 'Harder', 'Weak & hamza roots', counts.hard]] as const).map(
                  ([id, label, hint, n]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={prefs.level === id}
                      onClick={() => update({ level: id })}
                      className={`rounded-2xl border px-2 py-3 text-center transition-colors ${
                        prefs.level === id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/40'
                      }`}
                    >
                      <span className="block font-semibold text-foreground">{label}</span>
                      <span className="block text-[11px] text-muted-foreground">{hint}</span>
                      <span className="block text-[11px] text-muted-foreground">{n} verbs</span>
                    </button>
                  ),
                )}
              </div>
              <p className="px-1 text-xs text-muted-foreground">
                Harder: hollow (قالَ → قائِل، مَقول), defective (رَمى → رامٍ، مَرْمِيّ), doubled (أَحَبَّ → مُحِبّ) and hamza verbs.
              </p>
            </section>

            <label className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
              <input type="checkbox" checked={prefs.realOnly} onChange={() => update({ realOnly: !prefs.realOnly })} className="w-4 h-4 mt-0.5 accent-primary cursor-pointer" />
              <span className="flex-1">
                <span className="block font-medium text-foreground">Only words that actually exist</span>
                <span className="block text-xs text-muted-foreground">
                  Skip participles Arabic doesn't use (like the passive of نامَ). Off: you type them anyway, and pick what they would mean.
                </span>
              </span>
            </label>

            {verbDecks.length > 0 && (
              <section className="space-y-2" aria-label="Verbs from">
                <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Verbs from</h3>
                <div className="rounded-2xl border border-border bg-card overflow-hidden divide-y divide-border/60 max-h-72 overflow-y-auto">
                  <label className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
                    <input type="checkbox" aria-label="All decks" checked={!activeDecks} onChange={() => update({ decks: null })} className="w-4 h-4 accent-primary cursor-pointer" />
                    <span className="flex-1 font-medium text-foreground">All decks</span>
                    <span className="text-sm text-muted-foreground">{all.length}</span>
                  </label>
                  {verbDecks.map(({ deck, count }) => (
                    <label key={deck.id} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors">
                      <input type="checkbox" aria-label={`Deck ${deck.title}`} checked={!!activeDecks?.some((d) => d.id === deck.id)} onChange={() => toggleDeck(deck.id)}
                        className="w-4 h-4 accent-primary cursor-pointer" />
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{deck.title}</span>
                      <span className="text-sm text-muted-foreground">{count}</span>
                    </label>
                  ))}
                </div>
              </section>
            )}

            <button
              onClick={start}
              disabled={pool.length === 0}
              className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold transition-all active:scale-95 disabled:opacity-40"
            >
              {pool.length === 0 ? 'No verbs match' : `Start (${Math.min(SESSION, pool.length)} verbs)`}
            </button>
          </>
        )}
      </div>
    );
  }

  // -- Done --------------------------------------------------------------------

  if (phase === 'done' || !item) {
    const pct = score.total ? Math.round((score.right / score.total) * 100) : 0;
    return (
      <div className="space-y-4">
        <BackButton label="Learn" onClick={onBack} />
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4">
          <h3 className="text-xl font-bold text-foreground">Done!</h3>
          <p className="text-3xl font-bold text-primary">{score.right} / {score.total}</p>
          <p className="text-sm text-muted-foreground">{pct}% of answers right</p>
          <div className="flex gap-3 pt-2">
            <button onClick={start} className="flex-1 py-2.5 rounded-xl bg-secondary text-secondary-foreground font-medium transition-all active:scale-95">Again</button>
            <button onClick={() => setPhase('setup')} className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium transition-all active:scale-95">Settings</button>
          </div>
        </div>
      </div>
    );
  }

  // -- One verb ----------------------------------------------------------------

  const forms = item.form === 'Q' ? [...FORMS, 'Q'] : [...FORMS];
  const formOk = pickedForm === item.form;
  const meaningStep: Which | null = step === 'mean-active' ? 'active' : step === 'mean-passive' ? 'passive' : null;
  const nextLabel = step === 'summary' ? (index + 1 >= queue.length ? 'Finish' : 'Next verb →') : 'Continue →';
  const canAdvance =
    (step === 'form' && !!pickedForm) || (step === 'type' && !!graded) || (meaningStep !== null && !!picked[meaningStep]) || step === 'summary';

  const participleLine = (w: Which) => (
    <span>
      <Say text={item[w].ar} className="font-arabic text-xl text-foreground"><span dir="rtl">{item[w].ar}</span></Say>{' '}
      <span className={`text-sm ${item[w].exists ? 'text-muted-foreground' : 'text-warning'}`}>
        {item[w].exists ? `(${item[w].en})` : `would mean “${item[w].en}” (doesn't exist)`}
      </span>
    </span>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <BackButton label="Settings" onClick={() => setPhase('setup')} />
        <span className="text-sm text-muted-foreground">Verb {index + 1} / {queue.length} · {score.right}/{score.total}</span>
      </div>
      <div className="w-full bg-muted rounded-full h-1.5">
        <div className="bg-primary h-1.5 rounded-full transition-all duration-300" style={{ width: `${(index / queue.length) * 100}%` }} />
      </div>

      {/* The verb */}
      <div className="rounded-2xl border border-border bg-card p-5 text-center space-y-1">
        <p className="font-arabic text-4xl font-bold text-foreground" dir="rtl">
          <Say text={item.past}>{item.past}</Say>
        </p>
        <p className="font-arabic text-2xl text-muted-foreground" dir="rtl">{item.present}</p>
        {step === 'summary' && item.english && <p className="text-sm text-foreground pt-1">{item.english}</p>}
      </div>

      {/* 1. The form */}
      <section className="space-y-2" aria-label="Which form">
        <p className="text-sm font-medium text-foreground">1. Which form is it?</p>
        <div className="grid grid-cols-5 gap-2">
          {forms.map((f) => {
            const isRight = !!pickedForm && f === item.form;
            const isWrongPick = pickedForm === f && f !== item.form;
            return (
              <button
                key={f}
                type="button"
                onClick={() => chooseForm(f)}
                disabled={!!pickedForm}
                className={`rounded-xl border py-3 text-base font-semibold transition-colors ${
                  isRight ? 'border-success bg-success/15 text-success' : isWrongPick ? 'border-destructive bg-destructive/10 text-destructive' : 'border-border bg-card text-foreground hover:bg-muted/50'
                } ${pickedForm && !isRight && !isWrongPick ? 'opacity-40' : ''}`}
              >
                {f === 'Q' ? 'Quad' : f}
              </button>
            );
          })}
        </div>
        {pickedForm && (
          <p className={`text-sm ${formOk ? 'text-success' : 'text-destructive'}`}>
            {formOk ? 'Right' : 'Not quite'}: Form {item.form === 'Q' ? 'Q (quadriliteral)' : item.form}.
          </p>
        )}
      </section>

      {/* 2. The participles */}
      {step !== 'form' && (
        <section className="space-y-2" aria-label="Type the participles">
          <p className="text-sm font-medium text-foreground">2. Type the participles</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {asked.map((w, i) => (
              <div key={w} className="space-y-1">
                <label className="text-xs text-muted-foreground" htmlFor={`pp-${w}`}>
                  {LABEL[w]}{!item[w].exists && !prefs.realOnly ? ' · not used, type it anyway' : ''}
                </label>
                <input
                  id={`pp-${w}`}
                  ref={i === 0 ? firstInput : undefined}
                  value={typed[w]}
                  onChange={(e) => setTyped((t) => ({ ...t, [w]: e.target.value }))}
                  disabled={!!graded}
                  dir="rtl"
                  autoComplete="off"
                  className={`w-full font-arabic text-2xl bg-card border rounded-xl px-4 py-2.5 text-foreground focus:ring-2 focus:ring-primary/30 focus:outline-none ${
                    graded ? (graded[w].ok ? 'border-success' : 'border-destructive') : 'border-border'
                  }`}
                />
                {graded && (
                  <div className="text-sm space-y-0.5">
                    <p className="flex items-center gap-1.5">
                      {graded[w].ok ? <Check className="w-4 h-4 text-success" /> : <X className="w-4 h-4 text-destructive" />}
                      <Say text={item[w].ar} icon className="font-arabic text-xl text-foreground"><span dir="rtl">{item[w].ar}</span></Say>
                    </p>
                    {graded[w].note && <p className="text-xs text-destructive">{graded[w].note}</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
          {!graded && (
            <p className="text-xs text-muted-foreground">
              Letters count, plus the one vowel that tells active from passive when they share letters (مُعَلِّم / مُعَلَّم).
            </p>
          )}
          {step === 'type' && !graded && (
            <button
              onClick={checkTyping}
              disabled={asked.some((w) => !typed[w].trim())}
              className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold transition-all active:scale-95 disabled:opacity-40"
            >
              Check
            </button>
          )}
        </section>
      )}

      {/* 3. The meanings */}
      {(['active', 'passive'] as Which[])
        .filter((w) => asked.includes(w) && (picked[w] || meaningStep === w))
        .map((w) => (
          <section key={w} className="space-y-2" aria-label={`Meaning of the ${w} participle`}>
            <p className="text-sm font-medium text-foreground">
              3. What does <span className="font-arabic text-lg" dir="rtl">{item[w].ar}</span> mean?
              {!item[w].exists && <span className="text-warning"> (not used: what would it mean?)</span>}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {choices[w].map((m, i) => {
                const chosen = picked[w];
                const isRight = !!chosen && m === item[w].en;
                const isWrongPick = chosen === m && m !== item[w].en;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => chooseMeaning(w, m)}
                    disabled={!!chosen}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-3 text-start text-sm transition-colors ${
                      isRight ? 'border-success bg-success/15 text-foreground' : isWrongPick ? 'border-destructive bg-destructive/10 text-foreground' : 'border-border bg-card text-foreground hover:bg-muted/50'
                    } ${chosen && !isRight && !isWrongPick ? 'opacity-40' : ''}`}
                  >
                    <span className="shrink-0 rounded-md bg-muted px-1.5 text-xs text-muted-foreground">{i + 1}</span>
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}

      {/* Summary */}
      {step === 'summary' && (
        <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2 text-center" data-testid="participle-summary">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Form {item.form} · {item.hard ? 'weak root' : 'regular root'}</p>
          <p>{LABEL.active}: {participleLine('active')}</p>
          <p>{LABEL.passive}: {participleLine('passive')}</p>
        </div>
      )}

      {canAdvance && (
        <button onClick={advance} className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold transition-all active:scale-95">
          {nextLabel}
        </button>
      )}
      <p className="text-center text-[11px] text-muted-foreground">
        Enter to continue · 1–4 to pick a meaning
      </p>
    </div>
  );
};

export default ParticipleDrill;
