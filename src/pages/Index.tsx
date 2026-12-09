import { useState, useCallback, useEffect, useRef } from 'react';
import { BookOpen, Plus, Layers, List, GraduationCap, LogOut, RefreshCw, CloudOff } from 'lucide-react';
import AddWords from '@/components/AddWords';
import Flashcard, { ReviewDirection } from '@/components/Flashcard';
import FocusReview from '@/components/FocusReview';
import ClozePractice from '@/components/ClozePractice';
import EarTraining from '@/components/EarTraining';
import ReviewStats from '@/components/ReviewStats';
import { flushReviewLog, logReview } from '@/lib/review-log';
import { isIntensive } from '@/lib/intensive';
import { onSpeechOutage } from '@/lib/speech';
import PodcastPlayer from '@/components/podcasts/PodcastPlayer';
import { fetchPodcastById, type Podcast, type Register } from '@/lib/podcasts';
import ReviewComplete from '@/components/ReviewComplete';
import DeckList from '@/components/DeckList';
import LearningMode from '@/components/LearningMode';
import RelearnModal from '@/components/RelearnModal';
import RelearnSession from '@/components/RelearnSession';
import DeckReview from '@/components/DeckReview';
import { useRelearnDecks } from '@/hooks/useRelearnDecks';
import { practiceCopy } from '@/lib/relearn';
import { today } from '@/lib/day';
import { DeckContext } from '@/contexts/DeckContext';
import ConjugationDrill from '@/components/ConjugationDrill';
import PrepositionDrill from '@/components/PrepositionDrill';
import VerbMoodDrill from '@/components/VerbMoodDrill';
import ParticipleDrill from '@/components/ParticipleDrill';
import NumbersDrill from '@/components/NumbersDrill';
import TranslationPractice from '@/components/TranslationPractice';
import { DailyChallengePrompt } from '@/components/DailyChallenge';
import { takeDailyPrompt, markDailyPromptShown, prefetchToday } from '@/lib/translation-practice';
import MemorizeTranscript from '@/components/MemorizeTranscript';
import ListenToCards from '@/components/listen/ListenToCards';
import WordLookup from '@/components/WordLookup';
import { entryToCardFields, type DictionaryEntry } from '@/lib/dictionary';
import Library from '@/components/library/Library';
import HomeDashboard from '@/components/HomeDashboard';
import LearnHub, { type LearnDestination } from '@/components/LearnHub';
import AnkiTransfer from '@/components/AnkiTransfer';
import DeckExport from '@/components/DeckExport';
import RootExplorer from '@/components/roots/RootExplorer';
import FormsTab from '@/components/forms/FormsTab';
import FormExplorer from '@/components/forms/FormExplorer';
import DeckSearch from '@/components/DeckSearch';
import DictionaryScreen from '@/components/dictionary/DictionaryScreen';
import SettingsScreen from '@/components/SettingsScreen';
import PdfToAudio from '@/components/PdfToAudio';
import LearnDecks from '@/components/decks/LearnDecks';
import DeckBuilder from '@/components/decks/DeckBuilder';
import AdminDecks from '@/components/decks/AdminDecks';
import ImportWords from '@/components/decks/ImportWords';
import FeedbackForm from '@/components/FeedbackForm';
import { useDeckLibrary } from '@/hooks/useDeckLibrary';
import type { Deck } from '@/lib/deck-store';
import BottomNav, { SideNav, type Tab } from '@/components/BottomNav';
import VideoPlayerView from '@/components/daily-audio/VideoPlayerView';
import BackButton from '@/components/BackButton';
import WaznLogo from '@/components/WaznLogo';
import AppBackground from '@/components/backgrounds/AppBackground';
import NowPlayingBar from '@/components/NowPlayingBar';
import { installMediaWatcher } from '@/lib/now-playing';
import { useNowPlaying } from '@/hooks/useNowPlaying';
import { addXp, getSnapshot, lastSeenLevel, loadProgress, markLevelSeen, setBackground } from '@/lib/progress';
import { useProgress } from '@/hooks/useProgress';
import { LEVEL_XP, levelFor, xpForGrade } from '@/lib/levels';
import SessionSummaryDialog, { type SessionSummary } from '@/components/levels/SessionSummaryDialog';
import { checkBadges } from '@/lib/badges';
import { chaptersRead } from '@/lib/reading-log';
import { readStreak, recordStudyDay, streakFromDays } from '@/lib/streak';
import { readPreferences } from '@/lib/preferences';
import { Skeleton } from '@/components/ui/skeleton';
import { parsePath, pathFor, type View } from '@/lib/app-routes';
import { FlashCard, Rating, createCard, reviewCard, getDueCards, getLearnableCards, parseWordLine, scheduleFields, nextWave, isSentence } from '@/lib/spaced-repetition';
import SentenceOrder from '@/components/SentenceOrder';
import VowelingDrill from '@/components/VowelingDrill';
import { useCardMix } from '@/hooks/useCardMix';
import CardMixPicker from '@/components/CardMixPicker';
import { countKind, learnQueue, learnSplit, type CardMix } from '@/lib/learn-filter';
import { splitDuplicates } from '@/lib/duplicates';
import { queueAfterGrade, cardsCovered, sessionItems } from '@/lib/review-queue';
import { learnedRecently, RECENT_DAYS } from '@/lib/recent-words';
import { DeckActionsContext, type NewWord } from '@/contexts/DeckActionsContext';
import { useFlashcards } from '@/hooks/useFlashcards';
import { useHasKeyboard } from '@/hooks/useHasKeyboard';
import { useAuth } from '@/hooks/useAuth';
import { searchImage, backfillMissingImages } from '@/lib/unsplash';
import { tagCards, tagUntaggedDeck, repairVerbMasdarPairs } from '@/lib/auto-tag-deck';
import { markNeedsImage } from '@/lib/offline-cache';
import type { TaggedImportEntry } from '@/lib/import-tagged';
import { useToast } from '@/hooks/use-toast';

/**
 * The chapter filter that used to sit under the header is gone, but a device
 * that had one switched on still has it saved. Nothing reads it any more, so it
 * is cleared once rather than left behind.
 */
/** Screens that use the full width on a laptop; the rest keep a reading width. */
const WIDE_VIEWS = new Set<View>(['home', 'learnHub', 'library', 'deck', 'learnDecks', 'rootExplorer', 'lookup', 'verbForms', 'dictionary']);

const RETIRED_ACTIVE_GROUP_KEY = 'arabic-flashcards-active-group';

/** Supabase errors are plain objects, not Error instances — read .message off either. */
function errorReason(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

const Index = () => {
  const { cards, loading, addCards, updateCard, deleteCard, refetch, online, pendingCount } = useFlashcards();
  const { signOut, user } = useAuth();
  // The screen comes from the address, so a refresh, a bookmark or a shared
  // link opens where it points (see lib/app-routes).
  const [initial] = useState(() => parsePath(window.location.pathname) ?? { tab: 'home' as Tab, view: 'home' as View });
  const [tab, setTab] = useState<Tab>(initial.tab);
  const [view, setView] = useState<View>(initial.view);
  /** Where in the Library the address points ("bible/John/3"). */
  const [libraryPath, setLibraryPath] = useState(initial.libraryPath ?? '');
  /** Where in the dictionary the address points: "", a word, or "root/<root>". */
  const [dictPath, setDictPath] = useState(initial.dictPath ?? '');
  /** A search carried into the dictionary from Home or Learn. */
  const [dictQuery, setDictQuery] = useState('');
  /**
   * Arrived from a public dictionary page's "Add to my flashcards"
   * (/learn/dictionary/<word>?add=1): the word is added once it has loaded.
   * The flag is read once and dropped from the address, so a refresh does not
   * add it again.
   */
  const [dictAutoAdd, setDictAutoAdd] = useState(
    () => initial.view === 'dictionary' && new URLSearchParams(window.location.search).get('add') === '1',
  );
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('add')) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  const openDictionary = useCallback((target: { word?: string; root?: string; query?: string } = {}) => {
    setDictQuery(target.query ?? '');
    setDictPath(target.word ?? (target.root ? `root/${target.root}` : ''));
    setTab('learn');
    setView('dictionary');
  }, []);
  const [reviewItems, setReviewItems] = useState<{ card: FlashCard; direction: ReviewDirection }[]>([]);
  /**
   * True while running the practice set rather than the day's reviews.
   *
   * Practice deliberately writes nothing: the point is extra exposure on
   * demand, and if grading here moved the schedule then going through the set
   * twice in an evening would push this week's words out to next month —
   * the opposite of what asking for more practice means.
   */
  const [practising, setPractising] = useState(false);
  /** Study vocab, sentences or both — in Learn and in Review. */
  const [cardMix, setCardMix] = useCardMix();
  /** Full-screen, keyboard-driven review — the phone widget's session. */
  const [focusReview, setFocusReview] = useState(false);
  const [podcast, setPodcast] = useState<Podcast | null>(null);
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [showRelearnModal, setShowRelearnModal] = useState(false);
  /** The cards of the relearn run on screen, as in-memory copies (see lib/relearn). */
  const [relearnCards, setRelearnCards] = useState<FlashCard[]>([]);
  /** Bumped per run, so starting another begins from the first question. */
  const [relearnRun, setRelearnRun] = useState(0);
  // Bumped to tell the Library to return to its root, or to open the stored
  // reading position — both are actions only the Library can carry out.
  const [libraryReset, setLibraryReset] = useState(0);
  const [libraryResume, setLibraryResume] = useState(0);
  const { toast } = useToast();

  // XP and the chosen background, for whoever is signed in.
  useEffect(() => {
    void loadProgress(user?.id ?? null);
  }, [user?.id]);
  const progress = useProgress();

  // The play bar follows any audio or video that starts, on any screen.
  useEffect(() => installMediaWatcher(), []);
  // The podcast screen has the full player; the bar would only repeat it.
  const showPlayBar = useNowPlaying().active && view !== 'podcast';

  /**
   * The study session in progress (review, practice or learn) and the XP it
   * has earned. When the learner leaves the session's screen, it is summed up
   * in the summary dialog, with any level reached and background unlocked.
   */
  const session = useRef<{ label: string; startXp: number; startDayXp: number; earned: number } | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const earn = useCallback((amount: number) => {
    addXp(amount);
    if (session.current) session.current.earned += amount;
  }, []);
  const startSession = (label: string) => {
    endSession();
    const snap = getSnapshot();
    session.current = { label, startXp: snap.xp, startDayXp: snap.days[today()] ?? 0, earned: 0 };
  };
  const endSession = () => {
    const s = session.current;
    session.current = null;
    if (!s || s.earned <= 0) return;
    const goal = readPreferences().dailyGoal;
    setSummary({
      label: s.label,
      startXp: s.startXp,
      endXp: s.startXp + s.earned,
      earned: s.earned,
      goalReached: s.startDayXp < goal && s.startDayXp + s.earned >= goal,
      badges: newBadges(),
    });
  };
  /** Badges reached just now (see lib/badges). */
  const newBadges = () => {
    const snap = getSnapshot();
    return checkBadges({
      cards,
      longestStreak: streakFromDays(snap.days, readStreak(user?.id)).longest,
      chaptersRead: chaptersRead(),
      level: levelFor(snap.xp),
    });
  };
  const closeSummary = () => {
    setSummary(null);
    markLevelSeen(levelFor(getSnapshot().xp));
  };

  // Say so, once, when the recorded voice cannot be had; otherwise the only sign is a worse voice or none.
  useEffect(
    () => onSpeechOutage((reason) => toast({
      title: 'New recordings are unavailable',
      description: `${reason} Recorded words still play; anything without a recording uses your device's voice.`,
    })),
    [toast],
  );

  // Answers graded offline, or on a visit that ended before they were sent.
  useEffect(() => {
    void flushReviewLog(user?.id);
  }, [user?.id]);

  // Learn opens a session of its own; leaving review or Learn ends one.
  const prevView = useRef<View | null>(null);
  useEffect(() => {
    const prev = prevView.current;
    prevView.current = view;
    if (prev === view) return;
    if (prev === 'review' || prev === 'learnCards' || prev === 'relearn') endSession();
    if (view === 'learnCards') startSession('Learn');
    if (view === 'relearn') startSession('Relearn');
    // startSession/endSession only touch refs and setSummary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Badges reached outside a session (a chapter read, a streak carried over
  // from the widget) are announced on the way back to Home.
  useEffect(() => {
    if (view !== 'home' || !progress.loaded || loading || session.current) return;
    for (const b of newBadges()) toast({ title: `Badge earned: ${b.name}`, description: b.description });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, progress.loaded, loading]);

  // A level reached away from this screen (on the widget, or a session left
  // by closing the app) is celebrated once the totals arrive.
  useEffect(() => {
    if (!progress.loaded || !user?.id) return;
    const level = levelFor(progress.xp);
    const seen = lastSeenLevel();
    if (seen === null) markLevelSeen(level);
    else if (level > seen && !session.current) {
      setSummary((open) => open ?? { startXp: LEVEL_XP[seen - 1], endXp: progress.xp });
    }
    // Only when the totals (re)load, not on every XP earned in a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.loaded, user?.id]);
  const { admin: isDeckAdmin } = useDeckLibrary();
  // The learner's decks and their words: for the Relearn picker and for
  // narrowing the conjugation drill to particular decks.
  const relearnDecks = useRelearnDecks(showRelearnModal || view === 'conjugationDrill' || view === 'participleDrill');
  const backfillRan = useRef(false);
  const podcastLinkRan = useRef(false);
  const [podcastRegister, setPodcastRegister] = useState<Register | null>(null);

  // Each screen change becomes a history entry with its own address, so the
  // browser's Back walks back through screens instead of leaving the app.
  // When the address already matches (we got here by Back/Forward, or the
  // page just loaded) nothing is pushed. The tab is kept in the entry's
  // state because a few screens (My Deck, decks) can be reached from more
  // than one tab.
  const url = pathFor({ tab, view, libraryPath, dictPath, podcastId: podcast?.id ?? initial.podcastId });
  useEffect(() => {
    if (window.location.pathname === url) {
      window.history.replaceState({ ...(window.history.state ?? {}), waznTab: tab }, '');
      return;
    }
    window.history.pushState({ waznTab: tab }, '', url);
  }, [url, tab]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const loc = parsePath(window.location.pathname) ?? { tab: 'home' as Tab, view: 'home' as View };
      setTab((e.state?.waznTab as Tab | undefined) ?? loc.tab);
      setView(loc.view);
      if (loc.view === 'library') setLibraryPath(loc.libraryPath ?? '');
      if (loc.view === 'dictionary') setDictPath(loc.dictPath ?? '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Opened straight onto a podcast's address: fetch it, or fall back to Learn.
  useEffect(() => {
    if (initial.view !== 'podcast' || !initial.podcastId || !user) return;
    fetchPodcastById(initial.podcastId)
      .then((found) => {
        if (found) setPodcast(found);
        else setView('learnHub');
      })
      .catch(() => setView('learnHub'));
    // Only the address the app was opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // A Scriptable widget cannot run the app in place -- tapping a podcast in
  // its browse list is a URL open, same as every other deep link this app
  // gets. ?podcast=<id> lands straight on that podcast's player rather than
  // the browse-and-tap-around a fresh launch would otherwise need, and
  // &register= skips the picker too when the widget already asked.
  useEffect(() => {
    try {
      localStorage.removeItem(RETIRED_ACTIVE_GROUP_KEY);
    } catch {
      /* nothing was saved, or storage is unavailable */
    }
  }, []);

  useEffect(() => {
    if (!user || podcastLinkRan.current) return;
    const params = new URLSearchParams(window.location.search);
    const podcastId = params.get('podcast');
    if (!podcastId) return;
    podcastLinkRan.current = true;

    const register = params.get('register');
    const validRegister: Register | null =
      register === 'shaami' || register === 'fusha' || register === 'both' ? register : null;

    // The link has done its job once read; stripped so a refresh reopens
    // wherever the learner actually is rather than snapping back here.
    const url = new URL(window.location.href);
    url.searchParams.delete('podcast');
    url.searchParams.delete('register');
    window.history.replaceState({}, '', url.toString());

    fetchPodcastById(podcastId)
      .then((found) => {
        if (!found) return;
        setPodcast(found);
        setPodcastRegister(validRegister);
        setTab('learn');
        setView('podcast');
      })
      .catch((err) => console.error('Could not open the linked podcast:', err));
  }, [user]);

  // Catch-up work that needs a connection: tag cards that predate auto-tagging
  // or were added offline, and fetch the pictures those cards went without.
  // Resets when the connection drops so it runs again once we're back.
  useEffect(() => {
    if (loading || !online) {
      backfillRan.current = false;
      return;
    }
    if (backfillRan.current) return;
    backfillRan.current = true;

    (async () => {
      try {
        const summary = await tagUntaggedDeck();
        const filled = await backfillMissingImages(user?.id, cards, updateCard);
        if (summary.tagged > 0 || filled > 0) await refetch();
      } catch (err) {
        console.error('Deck backfill failed:', err);
      }
    })();
  }, [loading, online, user?.id, cards, updateCard, refetch]);

  const handleAddWords = async (lines: string[], chapter: string) => {
    setIsLoading(true);
    try {
      // Words already in the deck are left out before anything is looked up, so
      // a repeat costs no image search and no tagging.
      const candidates: FlashCard[] = [];
      for (const line of lines) {
        for (const { fusha, shaami, english } of parseWordLine(line)) {
          if (!fusha) continue;
          candidates.push({ ...createCard(fusha, english, null, shaami), group: chapter || null });
        }
      }
      const { fresh, duplicates } = splitDuplicates(cards, candidates);
      const skippedNote = duplicates.length > 0
        ? `${duplicates.length} already in your deck, skipped: ${duplicates.map((c) => c.word).join('، ')}`
        : '';
      if (fresh.length === 0) {
        toast({ title: 'Nothing new to add', description: skippedNote || 'Add at least one word.' });
        return;
      }

      let imageError: string | null = null;
      let imagesDeferred = false;
      const withImages: FlashCard[] = [];
      for (const card of fresh) {
        const { imageUrl, error, deferred } = await searchImage(card.english || card.word);
        if (error && !imageError) imageError = error;
        if (deferred) imagesDeferred = true;
        withImages.push({ ...card, imageUrl });
      }
      const { added: newCards, skipped } = await addCards(withImages);
      if (imagesDeferred) markNeedsImage(user?.id, newCards.map((c) => c.id));
      const found = newCards.filter((c) => c.imageUrl).length;
      const detail = imagesDeferred
        ? 'Saved on this device — pictures and tags fill in when you reconnect.'
        : imageError
          ? `${found} images found — image lookup failed for the rest: ${imageError}`
          : `${found} images found`;
      const alsoSkipped = skipped.length > 0 && duplicates.length === 0
        ? `${skipped.length} already in your deck, skipped`
        : skippedNote;
      toast({
        title: `Added ${newCards.length} word${newCards.length === 1 ? '' : 's'}`,
        description: alsoSkipped ? `${detail}. ${alsoSkipped}` : detail,
      });
      setView('home');
      try {
        await tagCards(newCards.map((c) => ({ id: c.id, word: c.word, shaami: c.shaami })));
        await refetch();
      } catch (tagErr) {
        console.error('Auto-tag failed:', tagErr);
      }
    } catch (err) {
      console.error(err);
      toast({ title: 'Error adding words', description: errorReason(err), variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const TAB_HOME_VIEW: Record<Tab, View> = {
    home: 'home',
    learn: 'learnHub',
    library: 'library',
    review: 'review',
    settings: 'settings',
  };

  const TAB_LABEL: Record<Tab, string> = {
    home: 'Home', learn: 'Learn', library: 'Library', review: 'Home', settings: 'Settings',
  };

  /** Tapping a tab always returns to that section's root, including the tab
   *  you are already on — the standard "tap again to go back up" shortcut. */
  const selectTab = (next: Tab) => {
    // Re-tapping Library while already there means "back to the top of the
    // Library", which only the Library itself can act on — hence the token.
    if (next === 'library' && tab === 'library') setLibraryReset((n) => n + 1);
    // A tab opens at its root; for the Library that is its front page.
    if (next === 'library') setLibraryPath('');
    setTab(next);
    if (next === 'review') return startReview();
    setView(TAB_HOME_VIEW[next]);
  };

  /** Reachable from any screen via the header's word-count badge. Leaves the
   *  active tab as it is, so BottomNav keeps showing where you actually came
   *  from — forcing it to Settings used to land Back on a Settings screen
   *  you never opened. */
  const goToDeck = () => {
    setView('deck');
  };

  const openLearnDestination = (destination: LearnDestination) => {
    switch (destination) {
      case 'learn': return setView('learnCards');
      case 'review': return startReview();
      case 'relearn': return setShowRelearnModal(true);
      case 'learnDecks': return setView('learnDecks');
      case 'dictionary': return openDictionary();
      case 'translationPractice': return openChallenge();
      default: return setView(destination as View);
    }
  };

  // Today's translation challenge: offered once a day on opening the app, and
  // kept on Home after that. Back from it returns wherever it was opened from.
  const [challengePrompt, setChallengePrompt] = useState(false);
  const [challengeFromHome, setChallengeFromHome] = useState(false);
  useEffect(() => {
    if (loading || !user?.id) return;
    // Opening the app straight onto the challenge counts as having been told.
    if (view === 'translationPractice') return markDailyPromptShown();
    if (takeDailyPrompt()) {
      setChallengePrompt(true);
      prefetchToday();
    }
    // Once per load, when the deck is ready: not again on every screen change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id]);

  const openChallenge = () => {
    setChallengePrompt(false);
    setChallengeFromHome(view === 'home');
    setTab('learn');
    setView('translationPractice');
  };

  /** Home's "continue reading" hands off to the Library, which reads the same
   *  stored position and opens straight into the reader. */
  const continueReading = (bookCode: string, chapter: number) => {
    try {
      localStorage.setItem('arabic-flashcards-bible-book', bookCode);
      localStorage.setItem('arabic-flashcards-bible-chapter', String(chapter));
    } catch {
      /* the Library falls back to its own stored position */
    }
    setTab('library');
    setView('library');
    setLibraryPath(`bible/${bookCode}/${chapter}`);
    setLibraryResume((n) => n + 1);
  };

  const groups = [...new Set(cards.map((c) => c.group).filter((g): g is string => !!g))].sort();
  /** What the study modes work from: the whole deck. */
  const studyCards = cards;

  /**
   * Review works from the whole deck: the spaced-repetition schedule is a
   * promise about every card, so one falling due is never left out.
   */
  const openSession = (pool: FlashCard[], practice: boolean, mix: CardMix = cardMix) => {
    setPractising(practice);
    startSession(practice ? 'Practice' : 'Review');
    setReviewItems(sessionItems(pool, mix));
    setCurrentIndex(0);
    setView('review');
  };

  const startReview = () => openSession(getDueCards(cards), false);

  // Opened on /review: start the day's review as soon as the deck is in.
  const reviewOpened = useRef(false);
  useEffect(() => {
    if (initial.view !== 'review' || loading || reviewOpened.current) return;
    reviewOpened.current = true;
    startReview();
    // startReview reads the deck, which is ready once loading is false.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  /** This week's words again, whether or not they are due. */
  const startPractice = () => openSession(learnedRecently(cards), true);

  /**
   * Switch between vocab, sentences and both. Mid-review, the session is
   * rebuilt from what is still due (or still in this week's practice set),
   * so a switch never repeats a card already graded today.
   */
  const changeCardMix = (mix: CardMix) => {
    setCardMix(mix);
    if (view === 'review') openSession(practising ? learnedRecently(cards) : getDueCards(cards), practising, mix);
  };

  /**
   * A word sent to the deck from whatever is being read.
   *
   * It lands unlearned, which is what puts it at the front of the Learn queue
   * rather than dropping it into a review schedule it has not earned.
   */
  const addWordFromReader = useCallback(
    async (word: NewWord) => {
      const { added } = await addCards([
        {
          ...createCard(word.word, word.english ?? null, null, null),
          root: word.root ?? null,
          wordType: (word.wordType as FlashCard['wordType']) ?? null,
          verbForm: (word.verbForm as FlashCard['verbForm']) ?? null,
          wordVoweled: word.wordVoweled ?? word.word,
          fushaPlural: word.fushaPlural ?? null,
          pastTense: word.pastTense ?? null,
          presentTense: word.presentTense ?? null,
          masdarForm: word.masdarForm ?? null,
        },
      ]);
      if (added.length === 0) {
        toast({ title: `${word.word} is already in your deck` });
        return;
      }
      toast({ title: `Added ${word.word}`, description: 'It is waiting in Learn.' });
    },
    [addCards, toast],
  );

  /** Several words from a reader at once: one write and one message. */
  const addWordsFromReader = useCallback(
    async (words: NewWord[]): Promise<number> => {
      const { added } = await addCards(
        words.map((word) => ({
          ...createCard(word.word, word.english ?? null, null, null),
          root: word.root ?? null,
          wordType: (word.wordType as FlashCard['wordType']) ?? null,
          verbForm: (word.verbForm as FlashCard['verbForm']) ?? null,
          wordVoweled: word.wordVoweled ?? word.word,
          fushaPlural: word.fushaPlural ?? null,
          pastTense: word.pastTense ?? null,
          presentTense: word.presentTense ?? null,
          masdarForm: word.masdarForm ?? null,
        })),
      );
      toast(
        added.length === 0
          ? { title: 'Those words are already in your deck' }
          : { title: `Added ${added.length} word${added.length === 1 ? '' : 's'}`, description: 'They are waiting in Learn.' },
      );
      return added.length;
    },
    [addCards, toast],
  );

  const handleRate = async (rating: Rating) => {
    const item = reviewItems[currentIndex];
    if (!practising) {
      const reviewed = reviewCard(item.card, rating);
      // The history first: it must not be lost if the write below is slow or fails.
      logReview(user?.id, {
        cardId: item.card.id,
        kind: isIntensive(item.card) ? 'ladder' : 'review',
        rating,
        intervalBefore: item.card.intervalDays,
        intervalAfter: reviewed.intervalDays,
      });
      await updateCard(reviewed.id, scheduleFields(reviewed));
    }
    // Grading a card is a genuine study action, so it counts toward the streak.
    recordStudyDay(user?.id);
    earn(xpForGrade(rating, practising));
    setReviewItems((items) => queueAfterGrade(items, currentIndex, rating));
    setCurrentIndex((i) => i + 1);
  };

  /**
   * Adds a dictionary entry to the deck as a new card.
   *
   * No image lookup: the entry already carries a gloss, a root and a form,
   * and an image search on a word like "before" returns noise. The card can
   * be given one later from My Deck.
   */
  const handleAddFromDictionary = async (entry: DictionaryEntry) => {
    const fields = entryToCardFields(entry);
    try {
      const { added } = await addCards([
        {
          ...createCard(fields.word, fields.english, null, null),
          root: fields.root,
          wordType: fields.wordType,
          verbForm: fields.verbForm,
          wordVoweled: fields.word,
          taggedAt: new Date().toISOString(),
        },
      ]);
      toast({ title: added.length === 0 ? `${fields.word} is already in your deck` : `Added ${fields.word}` });
    } catch (err) {
      console.error('Could not add the word:', err);
      toast({ title: 'Could not add that word', variant: 'destructive' });
      throw err;
    }
  };

  const handleDelete = async (id: string) => {
    await deleteCard(id);
  };

  const handleUpdateCard = async (id: string, updates: Partial<FlashCard>) => {
    await updateCard(id, updates);
  };

  /**
   * Relearning goes through the chosen cards again as a practice run, and
   * writes nothing: the stored cards keep their due dates, intervals and ease,
   * so it never disturbs the timed review (the same stance as Practice in
   * Review). It used to reset the cards themselves.
   */
  const handleStartRelearn = (cardIds: string[]) => {
    const chosen = new Set(cardIds);
    setRelearnCards(cards.filter((c) => chosen.has(c.id)).map(practiceCopy));
    setRelearnRun((n) => n + 1);
    setShowRelearnModal(false);
    setTab('learn');
    setView('relearn');
  };

  // Due count is global, matching the global review queue — a badge that
  // disagreed with the session it launches would be worse than no badge.
  const dueCount = getDueCards(cards).length;
  const upcomingWave = nextWave(cards);
  const recentlyLearned = learnedRecently(cards);
  const learnable = getLearnableCards(studyCards);
  const learnCards = learnQueue(learnable, cardMix);
  const learnWaiting = learnSplit(learnable);
  // What Learn will actually open on, so the count and the session agree.
  const learnCount = learnCards.length;
  const reviewDone = view === 'review' && currentIndex >= reviewItems.length;
  // What the session draws on before the vocab/sentences filter, for the
  // picker's counts and for saying what the other kind still holds.
  const reviewPool = view === 'review' ? (practising ? learnedRecently(cards) : getDueCards(cards)) : [];
  const reviewSplit = learnSplit(reviewPool);
  // The filter left nothing to go through, though the other kind is waiting.
  const reviewFilteredEmpty = view === 'review' && reviewItems.length === 0 && reviewPool.length > 0;
  // Offered when there is a choice to make, and kept while a filter is on so
  // it can always be turned off.
  const reviewMix = view === 'review' && ((reviewSplit.words > 0 && reviewSplit.sentences > 0) || cardMix !== 'both')
    ? <CardMixPicker value={cardMix} onChange={changeCardMix} counts={reviewSplit} label="Cards to review" />
    : null;
  const learnSplitNow = learnSplit(learnable);
  const learnMix = (learnSplitNow.words > 0 && learnSplitNow.sentences > 0) || cardMix !== 'both'
    ? <CardMixPicker value={cardMix} onChange={setCardMix} counts={learnSplitNow} label="Cards to learn" />
    : null;
  const hasKeyboard = useHasKeyboard();
  const reviewing = view === 'review' && !reviewDone && Boolean(reviewItems[currentIndex]);
  // A sentence is reviewed by ordering its words, which has no flip to
  // fullscreen and no grade keys, so Enter and the full-screen session stay
  // out of its way.
  const reviewingSentence = reviewing && isSentence(reviewItems[currentIndex].card);

  // Enter opens the full-screen session, from the review screen only. The
  // listener is hung here rather than inside FocusReview because the screen it
  // opens does not exist yet when the key is pressed.
  useEffect(() => {
    if (!reviewing || focusReview || reviewingSentence) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      setFocusReview(true);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [reviewing, focusReview, reviewingSentence]);

  // A session that runs out closes the full screen with it, rather than
  // leaving an empty card behind for the arrow keys to grade.
  useEffect(() => {
    if (!reviewing) setFocusReview(false);
  }, [reviewing]);

  if (loading) {
    // Shaped like the Home screen it is about to become, rather than a
    // centered sentence — this is the very first thing a freshly signed-up
    // reader sees, so it is worth more than a blank moment.
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="border-b border-border/60 bg-card/50 backdrop-blur-sm sticky top-0 z-10">
          <div className="mx-auto px-4 py-4 flex items-center justify-between w-full max-w-lg">
            <span className="flex items-center text-primary">
              <WaznLogo size={28} wordmark />
            </span>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto px-4 py-4 w-full max-w-lg space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-4 w-48" />
              </div>
              <Skeleton className="h-9 w-16 rounded-2xl shrink-0" />
            </div>
            <Skeleton className="h-16 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
            <Skeleton className="h-16 w-full rounded-2xl" />
          </div>
        </main>
      </div>
    );
  }

  return (
    <DeckContext.Provider value={cards}>
    <DeckActionsContext.Provider value={{ addWord: addWordFromReader, addWords: addWordsFromReader, openDictionary }}>
    <div className="isolate min-h-screen bg-background flex flex-col lg:ps-60">
      <AppBackground />
      <NowPlayingBar hidden={!showPlayBar} />
      <SessionSummaryDialog summary={summary} onClose={closeSummary} onUseBackground={(id) => void setBackground(id)} />
      <DailyChallengePrompt open={challengePrompt && !summary} onStart={openChallenge} onLater={() => setChallengePrompt(false)} />
      {/* Phone and tablet header; on a laptop the sidebar carries all of this. */}
      <header className="border-b border-border/60 bg-card/50 backdrop-blur-sm sticky top-0 z-10 lg:hidden">
        <div className="mx-auto px-4 py-4 flex items-center justify-between w-full max-w-lg">
          <button
            onClick={() => selectTab('home')}
            aria-label="Wazn — go to Home"
            className="flex items-center text-primary"
          >
            <WaznLogo size={28} wordmark />
          </button>
          <div className="flex items-center gap-3">
            {(!online || pendingCount > 0) && (
              <span
                className="flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                title={
                  online
                    ? `${pendingCount} change${pendingCount === 1 ? '' : 's'} waiting to sync`
                    : 'Offline — your work is saved on this device and syncs when you reconnect'
                }
              >
                <CloudOff className="w-3.5 h-3.5" />
                <span>{online ? `${pendingCount} to sync` : 'Offline'}</span>
              </span>
            )}
            <button
              onClick={goToDeck}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <Layers className="w-4 h-4" />
              <span>{cards.length} words</span>
            </button>
          </div>
        </div>
      </header>

      <main className={`flex-1 mx-auto w-full px-4 pt-8 max-w-lg lg:px-8 lg:pt-10 ${showPlayBar ? 'pb-48 lg:pb-32' : 'pb-28 lg:pb-12'} ${WIDE_VIEWS.has(view) ? 'lg:max-w-4xl' : 'lg:max-w-2xl'}`}>
        {view === 'home' && (
          <>
            <DeckSearch cards={cards} onLookUp={(q) => openDictionary({ query: q })} onOpenWord={(ref) => openDictionary({ word: ref })} className="mb-6" />
            {cards.length === 0 && user?.email && (
              <div className="rounded-xl border border-border/60 bg-muted/50 p-4 mb-5 text-sm text-muted-foreground space-y-1">
                <p className="text-foreground font-medium">This account has no cards yet.</p>
                <p>
                  You're signed in as <span className="text-foreground">{user.email}</span>. If your
                  words are on a different account, sign out and sign in with that email.
                </p>
              </div>
            )}
            <HomeDashboard
              userId={user?.id}
              dueCount={dueCount}
              nextWave={upcomingWave}
              recentCount={recentlyLearned.length}
              onPractice={startPractice}
              learnCount={learnCount}
              deckSize={cards.length}
              onReview={startReview}
              onLearn={() => { setTab('learn'); setView('learnCards'); }}
              onBrowseDecks={() => setView('learnDecks')}
              onContinueReading={continueReading}
              onBrowseLibrary={() => selectTab('library')}
              onSelectPractice={openLearnDestination}
              onOpenLevel={() => selectTab('settings')}
              onOpenChallenge={openChallenge}
            />
          </>
        )}

        {view === 'learnHub' && (
          <LearnHub
            dueCount={dueCount}
            learnCount={learnCount}
            wordsWaiting={learnWaiting.words}
            sentencesWaiting={learnWaiting.sentences}
            dueSplit={learnSplit(getDueCards(cards))}
            cardMix={cardMix}
            onCardMixChange={setCardMix}
            deckSize={cards.length}
            onSelect={openLearnDestination}
            onOpenPodcast={(p) => { setPodcast(p); setPodcastRegister(null); setView('podcast'); }}
            search={<DeckSearch cards={cards} onLookUp={(q) => openDictionary({ query: q })} onOpenWord={(ref) => openDictionary({ word: ref })} />}
          />
        )}

        {view === 'library' && (
          <Library
            resetToken={libraryReset}
            resumeToken={libraryResume}
            path={libraryPath}
            onPathChange={setLibraryPath}
          />
        )}

        {view === 'pdfToAudio' && <PdfToAudio onBack={() => setView('settings')} />}

        {view === 'learnDecks' && (
          <LearnDecks
            onBack={() => selectTab('home')}
            onBuildDeck={() => {
              setEditingDeck(null);
              setView('deckBuilder');
            }}
            onEditDeck={(deck) => {
              setEditingDeck(deck);
              setView('deckBuilder');
            }}
          />
        )}

        {view === 'deckBuilder' && (
          <DeckBuilder
            deck={editingDeck}
            admin={isDeckAdmin}
            onBack={() => setView('learnDecks')}
            onSaved={refetch}
          />
        )}

        {view === 'adminDecks' && <AdminDecks onBack={() => setView('settings')} />}

        {view === 'deckExport' && <DeckExport cards={cards} onBack={() => setView('settings')} />}

        {view === 'anki' && <AnkiTransfer cards={cards} onBack={() => setView('settings')} onImported={refetch} />}

        {view === 'importWords' && <ImportWords onBack={() => setView('settings')} />}

        {view === 'feedback' && <FeedbackForm onBack={() => setView('settings')} />}

        {view === 'settings' && (
          <SettingsScreen
            onOpenPdfToAudio={() => setView('pdfToAudio')}
            onOpenAddWords={() => setView('add')}
            onOpenImportWords={() => setView('importWords')}
            onOpenAnki={() => setView('anki')}
            onOpenExport={() => setView('deckExport')}
            onOpenAdminDecks={isDeckAdmin ? () => setView('adminDecks') : undefined}
            onOpenFeedback={() => setView('feedback')}
            email={user?.email}
            deckSize={cards.length}
            onSignOut={() => {
              // Back to the public front page, not a sign-in screen for /settings.
              window.history.replaceState(null, '', '/');
              return signOut();
            }}
            onOpenDeck={() => setView('deck')}
          />
        )}

        {view === 'add' && (
          <AddWords
            onAdd={handleAddWords}
            isLoading={isLoading}
            chapters={groups}
            onBack={() => setView('settings')}
          />
        )}

        {view === 'review' && !reviewDone && reviewItems[currentIndex] && (
          <div className="space-y-4">
            <BackButton onClick={() => selectTab('home')} label="Home" />
            {reviewMix}
            {practising && (
              <p className="rounded-xl border border-border bg-card px-3 py-2 text-center text-xs text-muted-foreground">
                Practising this week&rsquo;s words. Nothing here changes when they next come up.
              </p>
            )}
            {reviewingSentence ? (
              <div className="space-y-3">
                <p className="text-center text-xs text-muted-foreground tabular-nums">
                  {currentIndex + 1} / {reviewItems.length}
                </p>
                <SentenceOrder
                  key={`${reviewItems[currentIndex].card.id}-${currentIndex}`}
                  card={reviewItems[currentIndex].card}
                  rounds={2}
                  onDone={(correct) => handleRate(correct ? 'good' : 'again')}
                />
              </div>
            ) : (
              <Flashcard
                card={reviewItems[currentIndex].card}
                direction={reviewItems[currentIndex].direction}
                onRate={handleRate}
                progress={{ current: currentIndex + 1, total: reviewItems.length, cards: new Set(reviewItems.map((i) => i.card.id)).size }}
                deck={cards}
              />
            )}
            {hasKeyboard && !reviewingSentence && (
              <button
                onClick={() => setFocusReview(true)}
                className="mx-auto block text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Press Enter for full screen — review with the arrow keys
              </button>
            )}
          </div>
        )}

        {focusReview && reviewing && (
          <FocusReview
            card={reviewItems[currentIndex].card}
            direction={reviewItems[currentIndex].direction}
            onRate={handleRate}
            progress={{ current: currentIndex + 1, total: reviewItems.length }}
            deck={cards}
            practising={practising}
            onExit={() => setFocusReview(false)}
          />
        )}

        {reviewFilteredEmpty && (
          <div className="space-y-4">
            <BackButton onClick={() => selectTab('home')} label="Home" />
            {reviewMix}
            <p className="rounded-2xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No {cardMix === 'sentences' ? 'sentences' : 'vocab'} {practising ? 'to practise' : 'due'} right
              now — {countKind(
                cardMix === 'sentences' ? reviewSplit.words : reviewSplit.sentences,
                cardMix === 'sentences' ? 'words' : 'sentences',
              )} {practising ? 'to practise' : 'due'}.
            </p>
          </div>
        )}

        {reviewDone && !reviewFilteredEmpty && (
          <div className="space-y-4">
            {reviewPool.length > 0 && reviewMix}
            <ReviewComplete reviewed={cardsCovered(reviewItems)} onDone={() => selectTab('home')} />
          </div>
        )}

        {view === 'learnCards' && learnCards.length === 0 && learnable.length > 0 && (
          <div className="space-y-4">
            <BackButton onClick={() => setView('learnHub')} label="Learn" />
            {learnMix}
            <p className="rounded-2xl border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No {cardMix === 'sentences' ? 'sentences' : 'vocab'} waiting to learn — {countKind(
                cardMix === 'sentences' ? learnSplitNow.words : learnSplitNow.sentences,
                cardMix === 'sentences' ? 'words' : 'sentences',
              )} waiting.
            </p>
          </div>
        )}

        {view === 'deckReview' && (
          <DeckReview cards={cards} onUpdateCard={handleUpdateCard} onBack={() => setView('learnHub')} />
        )}

        {view === 'relearn' && relearnCards.length > 0 && (
          <RelearnSession
            key={relearnRun}
            cards={relearnCards}
            allCards={cards}
            onBack={() => setView('learnHub')}
            onEarn={earn}
          />
        )}

        {/* Opened by address with nothing chosen, e.g. after a reload. */}
        {view === 'relearn' && relearnCards.length === 0 && (
          <div className="space-y-4">
            <BackButton onClick={() => setView('learnHub')} label="Learn" />
            <div className="rounded-2xl border border-border bg-card px-4 py-8 text-center space-y-3">
              <p className="text-sm text-muted-foreground">Choose a deck or some cards to relearn.</p>
              <button
                onClick={() => setShowRelearnModal(true)}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                Choose cards
              </button>
            </div>
          </div>
        )}

        {view === 'learnCards' && (learnCards.length > 0 || learnable.length === 0) && (
          <LearningMode
            // A new mix is a new session: the queues are built on arrival.
            key={cardMix}
            header={learnMix}
            cards={learnCards}
            allCards={cards}
            onUpdateCard={(id, updates) => handleUpdateCard(id, updates)}
            onBack={() => setView('learnHub')}
            onEarn={earn}
          />
        )}

        {view === 'deck' && (
          <DeckList
            cards={cards}
            onDelete={handleDelete}
            onUpdateCard={handleUpdateCard}
            // Back returns to the root of the tab the deck was opened from: Home's
            // header link used to drop you in the Learn tab instead.
            onBack={() => setView(tab === 'review' ? 'home' : TAB_HOME_VIEW[tab])}
            backLabel={tab === 'review' ? 'Home' : TAB_LABEL[tab]}
          />
        )}

        {view === 'conjugationDrill' && (
          <ConjugationDrill cards={studyCards} decks={relearnDecks.decks} onBack={() => setView('learnHub')} />
        )}

        {view === 'prepositionDrill' && (
          <PrepositionDrill cards={studyCards} onBack={() => setView('learnHub')} />
        )}

        {view === 'participleDrill' && (
          <ParticipleDrill cards={studyCards} decks={relearnDecks.decks} onBack={() => setView('learnHub')} />
        )}

        {view === 'moodDrill' && (
          <VerbMoodDrill onBack={() => setView('learnHub')} />
        )}

        {view === 'vowelDrill' && (
          <VowelingDrill userId={user?.id} onBack={() => setView('learnHub')} onEarn={earn} />
        )}

        {view === 'numbersDrill' && (
          <NumbersDrill cards={studyCards} onBack={() => setView('learnHub')} />
        )}

        {view === 'translationPractice' && (
          <TranslationPractice
            backLabel={challengeFromHome ? 'Home' : 'Learn'}
            onBack={() => (challengeFromHome ? selectTab('home') : setView('learnHub'))}
          />
        )}

        {view === 'dictionary' && (
          <DictionaryScreen
            path={dictPath}
            onPathChange={(p) => { setDictQuery(''); setDictPath(p); }}
            deck={cards}
            onAdd={addWordFromReader}
            onBack={() => setView('learnHub')}
            initialQuery={dictQuery}
            onSearchBible={() => setView('lookup')}
            autoAdd={dictAutoAdd && !loading}
            onAutoAdded={() => setDictAutoAdd(false)}
          />
        )}

        {view === 'lookup' && (
          <WordLookup
            deck={cards}
            onBack={() => openDictionary()}
          />
        )}

        {view === 'rootExplorer' && <RootExplorer cards={cards} onBack={() => setView('learnHub')} />}

        {view === 'formExplorer' && <FormExplorer cards={cards} onBack={() => setView('learnHub')} />}

        {view === 'verbForms' && <FormsTab onBack={() => setView('learnHub')} />}

        {view === 'memorize' && <MemorizeTranscript onBack={() => setView('learnHub')} />}

        {view === 'cloze' && (
          <ClozePractice cards={cards} userId={user?.id} onBack={() => setView('learnHub')} onEarn={earn} />
        )}

        {view === 'earTraining' && (
          <EarTraining cards={cards} userId={user?.id} onBack={() => setView('learnHub')} onEarn={earn} />
        )}

        {view === 'stats' && (
          <ReviewStats cards={cards} userId={user?.id} onBack={() => setView('learnHub')} onRelearn={handleStartRelearn} />
        )}

        {view === 'listenCards' && (
          <ListenToCards cards={cards} onBack={() => setView('learnHub')} />
        )}

        {view === 'podcast' && podcast && (
          <PodcastPlayer
            podcast={podcast}
            initialRegister={podcastRegister}
            onBack={() => { setPodcastRegister(null); setView('learnHub'); }}
          />
        )}
      </main>

      {showRelearnModal && (
        <RelearnModal
          cards={cards}
          onClose={() => setShowRelearnModal(false)}
          onStartRelearn={handleStartRelearn}
          decks={relearnDecks.decks}
          decksLoading={relearnDecks.loading}
        />
      )}

      <BottomNav active={tab} onSelect={selectTab} dueCount={dueCount} />
      <SideNav
        active={tab}
        onSelect={selectTab}
        dueCount={dueCount}
        deckSize={cards.length}
        onOpenDeck={goToDeck}
        deckOpen={view === 'deck'}
        online={online}
        pendingCount={pendingCount}
      />
      <VideoPlayerView />
    </div>
    </DeckActionsContext.Provider>
    </DeckContext.Provider>
  );
};

export default Index;
