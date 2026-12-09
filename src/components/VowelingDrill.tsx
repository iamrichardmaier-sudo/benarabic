import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import BackButton from '@/components/BackButton';
import SpeakButton from '@/components/SpeakButton';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import {
  DEFAULT_SETTINGS, SHADDA, VOWEL_MARK, VOWEL_NAME, blankGuess, choosableVowels, editable, grade, isVoweled,
  joinsNext, parseSentence, renderSlot, shuffle, type Slot, type Vowel, type VowelSettings, type Word,
} from '@/lib/voweling';

interface VowelingDrillProps {
  userId?: string;
  onBack: () => void;
  /** Credit XP for a finished sentence. */
  onEarn?: (amount: number) => void;
}

type Source = 'cards' | 'daily';
interface Item {
  id: string;
  arabic: string;
  english: string | null;
  source: Source;
}

const SESSION = 8;
const SETTINGS_KEY = 'wazn-voweling-settings';
const ZWJ = '‍';
const DOTTED = '◌';

interface Saved extends VowelSettings {
  sources: Source[];
}

function readSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object') return { ...DEFAULT_SETTINGS, sources: ['cards', 'daily'], ...raw };
  } catch {
    /* fall through to the defaults */
  }
  return { ...DEFAULT_SETTINGS, sources: ['cards', 'daily'] };
}

function writeSaved(saved: Saved): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(saved));
  } catch {
    /* it just will not be remembered */
  }
}

/** Today in the learner's own time zone, as the daily challenges are dated. */
const today = () => new Date().toLocaleDateString('en-CA');

// The generated Supabase types predate these columns; this is the slice used here.
type Loose = {
  from: (t: string) => {
    select: (cols: string) => {
      not: (col: string, op: string, v: null) => PromiseLike<{ data: Record<string, unknown>[] | null }>;
      lte: (col: string, v: string) => PromiseLike<{ data: Record<string, unknown>[] | null }>;
    };
  };
};

async function loadItems(): Promise<Item[]> {
  const db = supabase as unknown as Loose;
  const [cards, daily] = await Promise.all([
    db.from('flashcards').select('id, fusha_sentence, fusha_sentence_en').not('fusha_sentence', 'is', null),
    db.from('translation_challenges').select('id, day, english, answer_key').lte('day', today()),
  ]);
  const items: Item[] = [];
  for (const row of cards.data ?? []) {
    const arabic = String(row.fusha_sentence ?? '').trim();
    if (isVoweled(arabic)) {
      items.push({ id: `c:${row.id}`, arabic, english: (row.fusha_sentence_en as string | null) ?? null, source: 'cards' });
    }
  }
  for (const row of daily.data ?? []) {
    const key = row.answer_key as { model_answer?: string } | null;
    const arabic = (key?.model_answer ?? '').trim();
    if (isVoweled(arabic)) items.push({ id: `d:${row.id}`, arabic, english: (row.english as string) ?? null, source: 'daily' });
  }
  // The same sentence on two cards is one sentence.
  const seen = new Set<string>();
  return items.filter((it) => (seen.has(it.arabic) ? false : (seen.add(it.arabic), true)));
}

const Toggle = ({ on, onClick, label, hint }: { on: boolean; onClick: () => void; label: string; hint: string }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={cn(
      'flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-start transition-all active:scale-[0.99]',
      on ? 'border-primary bg-primary/10' : 'border-border bg-card',
    )}
  >
    <span>
      <span className="block font-medium text-foreground">{label}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </span>
    <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40')}>
      {on && <Check className="h-3.5 w-3.5" />}
    </span>
  </button>
);

/**
 * Put the vowels back: a sentence from the learner's cards or from a past
 * daily challenge is shown bare, and every mark the learner chose to practise
 * has to be placed — the case endings above all. The marks not being
 * practised are shown already in place.
 */
const VowelingDrill = ({ userId, onBack, onEarn }: VowelingDrillProps) => {
  const [saved, setSaved] = useState<Saved>(readSaved);
  const [items, setItems] = useState<Item[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [phase, setPhase] = useState<'setup' | 'play' | 'done'>('setup');
  const [session, setSession] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<Slot[][]>([]);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState({ right: 0, total: 0, perfect: 0 });

  useEffect(() => {
    let live = true;
    loadItems()
      .then((it) => live && setItems(it))
      .catch(() => live && setLoadError(true));
    return () => { live = false; };
  }, [userId]);

  const settings: VowelSettings = saved;
  const update = (patch: Partial<Saved>) => {
    const next = { ...saved, ...patch };
    setSaved(next);
    writeSaved(next);
  };

  const pool = useMemo(() => (items ?? []).filter((it) => saved.sources.includes(it.source)), [items, saved.sources]);
  const counts = useMemo(() => ({
    cards: (items ?? []).filter((it) => it.source === 'cards').length,
    daily: (items ?? []).filter((it) => it.source === 'daily').length,
  }), [items]);
  const anyMark = saved.short || saved.tanween || saved.sukun || saved.shadda;

  const item = session[index];
  const words: Word[] = useMemo(() => (item ? parseSentence(item.arabic) : []), [item]);

  /** Every place the learner can put a mark, in reading order. */
  const stops = useMemo(() => {
    const out: [number, number][] = [];
    words.forEach((w, i) => w.slots.forEach((_, k) => {
      const can = editable(w, k, settings);
      if (can.vowel || can.shadda) out.push([i, k]);
    }));
    return out;
  }, [words, settings]);

  const startSentence = useCallback((it: Item | undefined) => {
    if (!it) return;
    const ws = parseSentence(it.arabic);
    setGuess(blankGuess(ws, settings));
    setChecked(false);
    const first: [number, number] | null = (() => {
      for (let i = 0; i < ws.length; i++) {
        for (let k = 0; k < ws[i].slots.length; k++) {
          const can = editable(ws[i], k, settings);
          if (can.vowel || can.shadda) return [i, k];
        }
      }
      return null;
    })();
    setCursor(first);
  }, [settings]);

  const start = () => {
    const picked = shuffle(pool).slice(0, SESSION);
    setSession(picked);
    setIndex(0);
    setScore({ right: 0, total: 0, perfect: 0 });
    setPhase('play');
    startSentence(picked[0]);
  };

  const move = useCallback((step: number) => {
    if (!cursor || stops.length === 0) return;
    const at = stops.findIndex(([i, k]) => i === cursor[0] && k === cursor[1]);
    const next = stops[Math.min(stops.length - 1, Math.max(0, at + step))];
    setCursor(next);
  }, [cursor, stops]);

  const canHere = cursor ? editable(words[cursor[0]], cursor[1], settings) : null;

  const setVowel = (v: Vowel | null) => {
    if (!cursor || checked || !canHere?.vowel) return;
    setGuess((g) => g.map((w, i) => (i !== cursor[0] ? w : w.map((s, k) => (k === cursor[1] ? { ...s, vowel: v } : s)))));
    if (v) move(1);
  };

  const toggleShadda = () => {
    if (!cursor || checked || !canHere?.shadda) return;
    setGuess((g) => g.map((w, i) => (i !== cursor[0] ? w : w.map((s, k) => (k === cursor[1] ? { ...s, shadda: !s.shadda } : s)))));
    if (!canHere.vowel) move(1);
  };

  const result = useMemo(() => (checked ? grade(words, guess, settings) : null), [checked, words, guess, settings]);

  const check = () => {
    if (checked || !item) return;
    const r = grade(words, guess, settings);
    setChecked(true);
    setScore((s) => ({ right: s.right + r.right, total: s.total + r.total, perfect: s.perfect + (r.right === r.total ? 1 : 0) }));
    onEarn?.(r.right === r.total ? 3 : 1);
  };

  const next = () => {
    if (index + 1 >= session.length) {
      setPhase('done');
      return;
    }
    setIndex(index + 1);
    startSentence(session[index + 1]);
  };

  // a / u / i for the short vowels, with Shift for tanween; o sukun; w shadda;
  // Backspace clears; the arrows move (left is forward in Arabic); Enter checks.
  useEffect(() => {
    if (phase !== 'play') return;
    const keys: Record<string, Vowel> = { a: 'a', u: 'u', i: 'i', A: 'an', U: 'un', I: 'in', o: 'o' };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (checked) next();
        else check();
      } else if (checked) {
        return;
      } else if (keys[e.key] && choosableVowels(settings).includes(keys[e.key])) {
        e.preventDefault();
        setVowel(keys[e.key]);
      } else if (e.key === 'w' && settings.shadda) {
        e.preventDefault();
        toggleShadda();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setVowel(null);
        move(-1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        move(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (phase === 'setup') {
    return (
      <div className="space-y-5">
        <BackButton onClick={onBack} label="Learn" />
        <div>
          <h1 className="text-xl font-bold text-foreground">Vowel the sentence</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            A sentence without its vowels: put back every mark you choose below. The ones you leave off are
            shown already in place.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Marks to place</h2>
          <Toggle on={saved.short} onClick={() => update({ short: !saved.short })} label="Short vowels" hint="Fatha, damma, kasra  ـَ ـُ ـِ" />
          <Toggle on={saved.tanween} onClick={() => update({ tanween: !saved.tanween })} label="Tanween" hint="ـً ـٌ ـٍ" />
          <Toggle on={saved.sukun} onClick={() => update({ sukun: !saved.sukun })} label="Sukun" hint="ـْ" />
          <Toggle on={saved.shadda} onClick={() => update({ shadda: !saved.shadda })} label="Shadda" hint="ـّ — and you find where it goes" />
        </section>

        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Where</h2>
          <div className="grid grid-cols-2 gap-2">
            {([['all', 'Every letter', 'The whole word'], ['endings', 'Endings only', 'The last letter: case and mood']] as const).map(([v, label, hint]) => (
              <button
                key={v}
                type="button"
                onClick={() => update({ scope: v })}
                aria-pressed={saved.scope === v}
                className={cn('rounded-xl border-2 px-3 py-3 text-start transition-all active:scale-[0.99]', saved.scope === v ? 'border-primary bg-primary/10' : 'border-border bg-card')}
              >
                <span className="block font-medium text-foreground">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sentences from</h2>
          <Toggle
            on={saved.sources.includes('cards')}
            onClick={() => update({ sources: saved.sources.includes('cards') ? saved.sources.filter((s) => s !== 'cards') : [...saved.sources, 'cards'] })}
            label="Your cards"
            hint={items ? `${counts.cards} example sentences` : 'Loading…'}
          />
          <Toggle
            on={saved.sources.includes('daily')}
            onClick={() => update({ sources: saved.sources.includes('daily') ? saved.sources.filter((s) => s !== 'daily') : [...saved.sources, 'daily'] })}
            label="Daily challenge answers"
            hint={items ? `${counts.daily} longer sentences, the model answers` : 'Loading…'}
          />
        </section>

        {loadError && <p className="text-sm text-destructive">The sentences could not be loaded. Check your connection and come back.</p>}

        <button
          onClick={start}
          disabled={!anyMark || pool.length === 0}
          className="w-full rounded-xl bg-primary py-3 font-medium text-primary-foreground transition-all enabled:active:scale-95 disabled:opacity-50"
        >
          {!anyMark ? 'Choose at least one mark' : items && pool.length === 0 ? 'No sentences yet' : `Start · ${Math.min(SESSION, pool.length)} sentences`}
        </button>
      </div>
    );
  }

  if (phase === 'done' || !item) {
    const pct = score.total ? Math.round((score.right / score.total) * 100) : 0;
    return (
      <div className="space-y-4">
        <BackButton onClick={onBack} label="Learn" />
        <div className="space-y-3 rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-4xl font-bold tabular-nums text-foreground">{pct}%</p>
          <p className="text-sm text-muted-foreground">
            {score.right} of {score.total} marks right · {score.perfect} of {session.length} sentences perfect
          </p>
          <button onClick={start} className="w-full rounded-xl bg-primary py-2.5 font-medium text-primary-foreground transition-all active:scale-95">
            Another round
          </button>
          <button onClick={() => setPhase('setup')} className="w-full rounded-xl border border-border py-2.5 font-medium text-foreground transition-all active:scale-95">
            Change the marks
          </button>
        </div>
      </div>
    );
  }

  const vowels = choosableVowels(settings);
  const current = cursor ? guess[cursor[0]]?.[cursor[1]] : null;

  return (
    <div className="space-y-4">
      <BackButton onClick={() => setPhase('setup')} label="Settings" />

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{index + 1} / {session.length}</span>
        <span>{score.right}/{score.total} marks</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted">
        <div className="h-1.5 rounded-full bg-primary transition-all duration-300" style={{ width: `${(index / session.length) * 100}%` }} />
      </div>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <p className="font-arabic text-[2rem] leading-[2.4] text-foreground" dir="rtl">
          {words.map((w, i) => (
            <span key={i} className="inline-block whitespace-nowrap">
              {w.lead}
              {w.slots.map((ref, k) => {
                const g = guess[i]?.[k] ?? ref;
                const can = editable(w, k, settings);
                const live = can.vowel || can.shadda;
                const here = !checked && cursor?.[0] === i && cursor?.[1] === k;
                const res = result?.slots[i]?.[k];
                // Each letter is its own span, so the joins are stitched back with ZWJ.
                const text = (k > 0 && joinsNext(w.slots, k - 1) ? ZWJ : '') + renderSlot(g) + (joinsNext(w.slots, k) ? ZWJ : '');
                return (
                  <span
                    key={k}
                    onClick={live && !checked ? () => setCursor([i, k]) : undefined}
                    className={cn(
                      live && !checked && 'cursor-pointer',
                      here && 'rounded bg-primary/25',
                      live && !checked && !here && !(g.vowel || g.shadda) && 'text-primary',
                      res?.asked && (res.ok ? 'text-success' : 'text-destructive'),
                      !live && 'text-foreground/80',
                    )}
                  >
                    {text}
                  </span>
                );
              })}
              {w.trail}{' '}
            </span>
          ))}
        </p>

        {item.english && <p className="text-sm text-muted-foreground">{item.english}</p>}

        {checked && result && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-sm font-medium text-foreground">
              {result.right === result.total ? 'Every mark right.' : `${result.right} of ${result.total} right. The sentence as it is written:`}
            </p>
            {result.right !== result.total && (
              <p className="font-arabic text-2xl leading-loose text-foreground" dir="rtl">
                {words.map((w, i) => (
                  <span key={i}>
                    {w.lead}
                    {w.slots.map((ref, k) => {
                      const res = result.slots[i]?.[k];
                      const text = (k > 0 && joinsNext(w.slots, k - 1) ? ZWJ : '') + renderSlot(ref) + (joinsNext(w.slots, k) ? ZWJ : '');
                      return <span key={k} className={cn(res?.asked && !res.ok && 'rounded bg-destructive/15 text-destructive')}>{text}</span>;
                    })}
                    {w.trail}{' '}
                  </span>
                ))}
              </p>
            )}
            <div className="flex items-center gap-2">
              <SpeakButton word={item.arabic} size={16} />
              <span className="text-xs text-muted-foreground">{item.source === 'daily' ? 'From a daily challenge' : 'From your cards'}</span>
            </div>
          </div>
        )}
      </div>

      {!checked ? (
        <>
          <div className="sticky bottom-20 z-10 space-y-2 rounded-2xl border border-border bg-background/95 p-3 backdrop-blur">
            <div className="grid grid-cols-4 gap-2">
              {vowels.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVowel(v)}
                  disabled={!canHere?.vowel}
                  aria-label={VOWEL_NAME[v]}
                  title={VOWEL_NAME[v]}
                  className={cn(
                    'rounded-xl border-2 py-2 font-arabic text-3xl leading-none transition-all enabled:active:scale-95 disabled:opacity-40',
                    current?.vowel === v ? 'border-primary bg-primary/10' : 'border-border bg-card',
                  )}
                >
                  {DOTTED}{VOWEL_MARK[v]}
                </button>
              ))}
              {settings.shadda && (
                <button
                  type="button"
                  onClick={toggleShadda}
                  disabled={!canHere?.shadda}
                  aria-label="shadda"
                  title="shadda"
                  className={cn(
                    'rounded-xl border-2 py-2 font-arabic text-3xl leading-none transition-all enabled:active:scale-95 disabled:opacity-40',
                    current?.shadda ? 'border-primary bg-primary/10' : 'border-border bg-card',
                  )}
                >
                  {DOTTED}{SHADDA}
                </button>
              )}
              <button
                type="button"
                onClick={() => { setVowel(null); if (current?.shadda) toggleShadda(); }}
                disabled={!canHere}
                aria-label="clear"
                className="flex items-center justify-center rounded-xl border-2 border-border bg-card py-2 text-muted-foreground transition-all enabled:active:scale-95 disabled:opacity-40"
              >
                <RotateCcw className="h-5 w-5" />
              </button>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => move(-1)} className="flex-1 rounded-xl border border-border py-2 text-sm text-foreground">→ Back</button>
              <button type="button" onClick={() => move(1)} className="flex-1 rounded-xl border border-border py-2 text-sm text-foreground">Next letter ←</button>
            </div>
          </div>
          <button onClick={check} className="w-full rounded-xl bg-primary py-2.5 font-medium text-primary-foreground transition-all active:scale-95">
            Check
          </button>
          <p className="hidden text-center text-xs text-muted-foreground md:block">
            Keys: a u i · Shift for tanween · o sukun · w shadda · ← → move · Enter check
          </p>
        </>
      ) : (
        <button onClick={next} className="w-full rounded-xl bg-primary py-2.5 font-medium text-primary-foreground transition-all active:scale-95">
          {index + 1 < session.length ? 'Next →' : 'Finish'}
        </button>
      )}
    </div>
  );
};

export default VowelingDrill;
