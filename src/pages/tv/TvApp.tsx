/**
 * Wazn on a TV (/tv): the Scriptable review session, made for a remote.
 *
 * OK flips the card, ◀ is Again and ▶ is Easy, ▲▼ scroll a long answer,
 * play/pause says the word again and Back ends the session. It reads and
 * writes the same flashcards as the phone, through the same code, so a card
 * graded here is graded everywhere.
 *
 * Signing in is done from the phone: the TV shows a code and a QR code, and
 * /tv/link on a signed-in phone approves it (see ./TvSignIn).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useFlashcards } from '@/hooks/useFlashcards';
import { supabase } from '@/integrations/supabase/client';
import WaznLogo from '@/components/WaznLogo';
import { cardFontById, loadCardFont } from '@/lib/card-fonts';
import { readPreferences } from '@/lib/preferences';
import { addXp, loadProgress } from '@/lib/progress';
import { xpForGrade } from '@/lib/levels';
import { recordStudyDay } from '@/lib/streak';
import { logReview } from '@/lib/review-log';
import { isIntensive } from '@/lib/intensive';
import { cardsCovered, queueAfterGrade } from '@/lib/review-queue';
import { getDueCards, nextWave, reviewCard, scheduleFields, type FlashCard, type Rating } from '@/lib/spaced-repetition';
import { playSpeech, stopSpeech } from '@/lib/speech';
import { answerRows, metaLine } from '@/lib/tv';
import TvSignIn from './TvSignIn';
import { useTvKeys } from './useTvKeys';
import './tv.css';

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const said = (card: FlashCard) => card.wordVoweled || card.word;

function sizeClass(text: string): string {
  if (text.length > 30) return 'tv-ar xs';
  if (text.length > 12) return 'tv-ar sm';
  return 'tv-ar';
}

function timeOf(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function Shell({ children, header }: { children: React.ReactNode; header?: React.ReactNode }) {
  return (
    <div className="tv">
      <header className="tv-header">
        <span className="tv-logo">
          <WaznLogo size={36} /> WAZN
        </span>
        {header ?? <span style={{ flex: 1 }} />}
      </header>
      {children}
    </div>
  );
}

type Item = { card: FlashCard };

function TvReview({ userId }: { userId: string }) {
  const { cards, loading, updateCard, refetch, pendingCount, online } = useFlashcards();
  const [queue, setQueue] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [flash, setFlash] = useState<'again' | 'easy' | null>(null);
  const [hit, setHit] = useState<'again' | 'easy' | 'flip' | null>(null);
  const [focus, setFocus] = useState(0);
  const [checking, setChecking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const font = useMemo(() => cardFontById(readPreferences().cardFont), []);

  useEffect(() => {
    void loadProgress(userId);
  }, [userId]);
  useEffect(() => {
    loadCardFont(font);
  }, [font]);
  useEffect(() => () => stopSpeech(), []);

  // One session per visit: the due cards as they stood when it began.
  useEffect(() => {
    if (loading || started) return;
    setQueue(shuffled(getDueCards(cards)).map((card) => ({ card })));
    setIndex(0);
    setFlipped(false);
    setEnded(false);
    setFocus(0);
    setStarted(true);
  }, [loading, started, cards]);

  const current = !ended && index < queue.length ? queue[index] : null;
  const phase = !started ? 'loading' : current ? 'review' : queue.length === 0 ? 'empty' : 'done';

  // The word is said when it appears, as on the phone.
  useEffect(() => {
    if (current) void playSpeech(said(current.card));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.card.id, index]);

  const pulse = (which: 'again' | 'easy' | 'flip') => {
    setHit(which);
    window.setTimeout(() => setHit(null), 160);
  };

  const flip = () => {
    pulse('flip');
    setFlipped((f) => {
      if (!f && current) void playSpeech(said(current.card));
      return !f;
    });
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const grade = (rating: Rating) => {
    const item = queue[index];
    if (!item) return;
    const reviewed = reviewCard(item.card, rating);
    // The history first, as in the web app: it must not be lost if the write is slow.
    logReview(userId, {
      cardId: item.card.id,
      kind: isIntensive(item.card) ? 'ladder' : 'review',
      rating,
      intervalBefore: item.card.intervalDays,
      intervalAfter: reviewed.intervalDays,
    });
    void updateCard(reviewed.id, scheduleFields(reviewed));
    recordStudyDay(userId);
    addXp(xpForGrade(rating));
    const shown = rating === 'again' ? 'again' : 'easy';
    pulse(shown);
    setFlash(shown);
    window.setTimeout(() => setFlash(null), 380);
    setQueue((q) => queueAfterGrade(q, index, rating));
    setIndex((i) => i + 1);
    setFlipped(false);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const checkAgain = async () => {
    setChecking(true);
    await refetch();
    setChecking(false);
    setStarted(false);
  };

  const actions = [
    { label: checking ? 'Checking…' : 'Check for more', run: () => void checkAgain() },
    { label: 'Sign out', run: () => void supabase.auth.signOut() },
  ];

  useTvKeys((action) => {
    if (phase === 'review') {
      switch (action) {
        case 'select':
          flip();
          return true;
        case 'left':
          if (flipped) grade('again');
          else flip();
          return true;
        case 'right':
          if (flipped) grade('easy');
          else flip();
          return true;
        case 'up':
        case 'down':
          scrollRef.current?.scrollBy({ top: (action === 'up' ? -0.3 : 0.3) * window.innerHeight });
          return true;
        case 'replay':
          if (current) void playSpeech(said(current.card));
          return true;
        case 'back':
          // Everything graded so far is already saved; this just stops.
          stopSpeech();
          setEnded(true);
          return true;
      }
    }
    if (phase === 'done' || phase === 'empty') {
      switch (action) {
        case 'left':
        case 'up':
          setFocus((f) => Math.max(0, f - 1));
          return true;
        case 'right':
        case 'down':
          setFocus((f) => Math.min(actions.length - 1, f + 1));
          return true;
        case 'select':
          actions[focus].run();
          return true;
        case 'back':
          return false; // let the TV close the app
      }
    }
    return false;
  });

  const graded = cardsCovered(queue.slice(0, index));
  const total = cardsCovered(queue);
  const status = !online ? 'Offline — grades will sync' : pendingCount > 0 ? `Syncing ${pendingCount}…` : null;

  const header = phase === 'review' ? (
    <>
      <div className="tv-bar">
        <div className="tv-fill" style={{ width: `${queue.length ? (index / queue.length) * 100 : 0}%` }} />
      </div>
      <span className="tv-count">{index + 1} / {queue.length}</span>
    </>
  ) : (
    <span style={{ flex: 1 }} />
  );

  if (phase === 'loading') {
    return (
      <Shell>
        <main className="tv-main"><div className="tv-center"><p>Loading your cards…</p></div></main>
      </Shell>
    );
  }

  if (phase !== 'review' || !current) {
    const wave = nextWave(cards);
    return (
      <Shell header={<>{header}{status && <span className="tv-sync">{status}</span>}</>}>
        <main className="tv-main">
          <div className="tv-center">
            <h1>{phase === 'empty' ? 'Nothing to review right now' : 'Done for now'}</h1>
            {phase === 'done' && (
              <p>{graded} {graded === 1 ? 'card' : 'cards'} reviewed{graded < total ? ` of ${total}` : ''}. Every grade is saved to your account.</p>
            )}
            {wave && <p>{wave.count} more {wave.count === 1 ? 'comes' : 'come'} due at {timeOf(wave.at)}.</p>}
            {phase === 'empty' && !wave && <p>New cards arrive here once you've learned them in the app.</p>}
            <div className="tv-actions">
              {actions.map((a, i) => (
                <button key={a.label} className={`tv-action${i === focus ? ' focus' : ''}`} onClick={a.run} tabIndex={-1}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </main>
        <div className="tv-tip">◀ ▶ choose · OK select · Back to exit</div>
      </Shell>
    );
  }

  const card = current.card;
  const meta = metaLine(card);
  const rows = flipped ? answerRows(card) : [];
  const word = said(card);

  return (
    <Shell header={<>{header}{status && <span className="tv-sync">{status}</span>}</>}>
      <main className="tv-main">
        <div className="tv-scroll" ref={scrollRef}>
          <div className="tv-card">
            <div className={sizeClass(word)} style={{ fontFamily: font.family }}>{word}</div>
            {!flipped && <div className="tv-front-hint">Press OK to see the answer</div>}
            {flipped && (
              <>
                {card.english && <div className="tv-en">{card.english}</div>}
                {(meta.root || meta.rest) && (
                  <div className="tv-meta">
                    {meta.root && <span className="rt">{meta.root}</span>}
                    {meta.root && meta.rest && ' · '}
                    {meta.rest}
                  </div>
                )}
                {card.imageUrl && <img className="tv-img" src={card.imageUrl} alt="" />}
                {(rows.length > 0 || card.quranExample) && (
                  <div className="tv-detail">
                    {rows.length > 0 && (
                      <div className="tv-sect">
                        <h3>Its other forms</h3>
                        {rows.map((r) => (
                          <div className="tv-row" key={r.label + r.value}>
                            <span className="lbl">{r.label}</span>
                            <span className="val" style={{ fontFamily: font.family }}>{r.value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {card.quranExample && (
                      <div className="tv-sect">
                        <h3>In the Qur'an</h3>
                        <div className="tv-qur-ar" style={{ fontFamily: font.family }}>{card.quranExample}</div>
                        {card.quranExampleEn && <div className="tv-qur-en">{card.quranExampleEn}</div>}
                        {card.quranReference && <div className="tv-qur-ref">{card.quranReference}</div>}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <div className={`tv-flash${flash ? ' on' : ''}`} style={{ background: flash === 'again' ? 'var(--again)' : 'var(--easy)' }}>
          {flash === 'again' ? 'Again' : 'Easy'}
        </div>
      </main>
      <div className="tv-tip">{flipped ? '▲ ▼ scroll · ⏯ hear it again · Back to finish' : '⏯ hear it again · Back to finish'}</div>
      <footer className="tv-footer">
        <div className={`tv-btn again${flipped ? '' : ' dim'}${hit === 'again' ? ' hit' : ''}`}><span className="k">◀</span> Again</div>
        <div className={`tv-btn flip${hit === 'flip' ? ' hit' : ''}`}><span className="k">OK</span> {flipped ? 'Hide answer' : 'Show answer'}</div>
        <div className={`tv-btn easy${flipped ? '' : ' dim'}${hit === 'easy' ? ' hit' : ''}`}>Easy <span className="k">▶</span></div>
      </footer>
    </Shell>
  );
}

const TvApp = () => {
  const { user, loading } = useAuth();
  useEffect(() => {
    document.title = 'Wazn TV';
  }, []);

  const onLoading = useCallback(
    () => (
      <Shell>
        <main className="tv-main"><div className="tv-center"><p>Loading…</p></div></main>
      </Shell>
    ),
    [],
  );

  if (loading) return onLoading();
  if (!user) {
    return (
      <Shell>
        <TvSignIn />
      </Shell>
    );
  }
  return <TvReview userId={user.id} />;
};

export default TvApp;
