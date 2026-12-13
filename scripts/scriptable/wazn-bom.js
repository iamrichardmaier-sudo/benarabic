// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: brown; icon-glyph: book-open;

/**
 * Wazn — Book of Mormon reader (Scriptable, iOS)
 * ---------------------------------------------------------------------------
 * Tap it on the home screen and it opens on the verse you were last reading.
 *
 *  - Arabic first, in a proper book face. English only when asked: the EN
 *    button puts it under every verse; tapping a verse number shows just that
 *    one.
 *  - Swipe right for the next chapter, left for the previous — the way an
 *    Arabic book turns.
 *  - Tap a word for its meaning, root (and what the root means), verb form
 *    (and what the form does) and part of speech, as in the app. ★ saves it;
 *    saved words go into the "Book of Mormon" deck in one tap, from the end
 *    of the chapter or the ★ list. Saves made offline wait and go through
 *    the next time there is a signal.
 *  - Chapters are kept on the phone once read, and the next one is fetched
 *    ahead, so turning the page is instant. Settings → "Download the whole
 *    book" keeps all of it for a flight.
 *
 * The text is NOT in this file or in the repository. It lives in the Wazn
 * database, readable only by the signed-in account that loaded it, and is
 * fetched with the same Keychain sign-in the Wazn Review script uses.
 *
 * SETUP
 *   1. Scriptable → + → paste this file → name it "Wazn Book of Mormon".
 *   2. Run it once. If Wazn Review is already set up on this phone it signs
 *      in by itself; otherwise it asks for the Wazn email and password once
 *      (kept in the iOS Keychain, never in the file).
 *   3. Home screen → add a Scriptable widget → Script: this one,
 *      When Interacting: Run Script. The widget shows where you are and how
 *      far through the book.
 */

// ---------------------------------------------------------------- config

const SUPABASE_URL = "https://fphpcfecgnfoogfaeihu.supabase.co";
// Publishable anon key — the same value the web app ships to browsers. It is
// not a secret; row-level security is what protects the data.
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZwaHBjZmVjZ25mb29nZmFlaWh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQzNzY2NjAsImV4cCI6MjA5OTk1MjY2MH0.2OXlbp8EuQpgv0Mnk5Ps3XbL16-vI8vDDRTWi4yYOk4";
const DEFAULT_EMAIL = "rbm66@byu.edu";

// Shared with Wazn Review, so one sign-in serves both scripts.
const KEY_EMAIL = "wazn.email";
const KEY_PASSWORD = "wazn.password";
const KEY_SESSION = "wazn.bom.session";

const DECK_TITLE = "Book of Mormon";
const XP_PER_CHAPTER = 10;
// Word tags improve as the nightly tagging fills the gaps, so a kept chapter
// asks for its tags again after this long.
const TAGS_STALE_MS = 2 * 24 * 3600 * 1000;
const DECK_STALE_MS = 6 * 3600 * 1000;
const ROOTS_STALE_MS = 7 * 24 * 3600 * 1000;

// ---- page (begin) — pure functions only: the test suite builds this part ----

// [code, English, Arabic as the text spells it, chapters]
const BOOKS = [
  ["1Ne", "1 Nephi", "نافي الأَوَّل", 22],
  ["2Ne", "2 Nephi", "نافي الثّاني", 33],
  ["Jacob", "Jacob", "يَعْقوب", 7],
  ["Enos", "Enos", "أَنوش", 1],
  ["Jarom", "Jarom", "ياروم", 1],
  ["Omni", "Omni", "عُمْني", 1],
  ["WofM", "Words of Mormon", "كَلِماتُ مورْمون", 1],
  ["Mosiah", "Mosiah", "موصَيا", 29],
  ["Alma", "Alma", "أَلْما", 63],
  ["Hel", "Helaman", "حيلامان", 16],
  ["3Ne", "3 Nephi", "نافي الثّالِث", 30],
  ["4Ne", "4 Nephi", "نافي الرّابِع", 1],
  ["Morm", "Mormon", "مورْمون", 9],
  ["Ether", "Ether", "إيثَر", 15],
  ["Moro", "Moroni", "موروني", 10],
];

// A copy of VERB_FORM_GLOSSES in src/lib/morphology.ts (the test checks they
// agree): [pattern, summary, detail].
const FORMS = {
  I: ["فَعَلَ", "The plain action", "The base form. It carries the root idea with nothing added — whatever the root means at its simplest."],
  II: ["فَعَّلَ", "Causative or intensive", "Doubling the middle letter either makes someone else do the action, or makes it thorough and repeated."],
  III: ["فاعَلَ", "Done to or with someone", "Stretching the first vowel points the action at another party — you do it to them, or alongside them."],
  IV: ["أَفعَلَ", "Causative", "A prefixed hamza makes something or someone undergo the root action. Often blunter and more transitive than Form II."],
  V: ["تَفَعَّلَ", "Form II turned back on itself", "Form II with تَـ in front: the subject undergoes or takes on that action themselves, rather than doing it to another."],
  VI: ["تَفاعَلَ", "Mutual, between parties", "Form III with تَـ in front: two or more parties do it to each other, back and forth."],
  VII: ["اِنفَعَلَ", "It simply happens", "The subject just undergoes the action, with nobody in view doing it. Close to an English passive with no agent."],
  VIII: ["اِفتَعَلَ", "Done for oneself", "An infixed تـ turns the action inward — done to or for the subject. Meanings here drift idiomatic more often than in other forms."],
  IX: ["اِفعَلَّ", "Colours and defects", "Reserved for turning a colour or taking on a physical defect. Rare outside that narrow job."],
  X: ["اِستَفعَلَ", "Seeking or deeming", "اِستَـ means asking for the root action, seeking it out, or judging something to have that quality."],
};

const DEFAULT_SETTINGS = {
  size: 30,          // Arabic text size, px
  font: "amiri",     // amiri | naskh | scheherazade
  theme: "auto",     // auto | light | sepia | dark
  vowels: "all",     // all | endings | none
  english: false,    // English under every verse
  layout: "verses",  // verses | flow
  marks: true,       // underline words already in the deck
};

/** Leading and trailing punctuation, stripped the same way the tagging
 *  pipeline did (src/lib/bible-words.ts), so a word finds its tag row. */
function lookupKey(word) {
  return String(word).replace(/^[.,،؛:؟!"«»()]+|[.,،؛:؟!"«»()]+$/g, "");
}

/** The pieces of a verse: words to tap, and the spaces and dashes between
 *  them. A dash glued between two words (كَلِمَةُ—وَ) splits them, so both
 *  halves are tappable. */
function tokens(text) {
  const out = [];
  for (const piece of String(text).split(/(\s+|—)/)) {
    if (!piece) continue;
    if (/^\s+$/.test(piece) || piece === "—") out.push({ t: piece, w: false });
    else out.push({ t: piece, w: true, k: lookupKey(piece) });
  }
  return out;
}

/** A surface with a joined وَ / فَ taken off, for a word only tagged bare. */
function withoutConjunction(surface) {
  const m = /^[وف][\u064B-\u0652]*(.+)$/.exec(surface);
  return m && m[1].length > 1 ? m[1] : null;
}

/** Every key a chapter's words could be found under. */
function chapterSurfaces(verses) {
  const set = new Set();
  for (const v of verses) {
    for (const tok of tokens(v.a)) {
      if (!tok.w || !tok.k) continue;
      set.add(tok.k);
      const bare = withoutConjunction(tok.k);
      if (bare) set.add(bare);
    }
  }
  return [...set];
}

/** Safe inside a <script> element. */
function scriptJSON(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const PAGE_CSS = `
:root{--bg:#FDF8F2;--ink:#2B2118;--soft:#5d4f42;--muted:#9a8a79;--line:rgba(43,33,24,.12);--card:#fff;--accent:#C2622A;--accent-soft:rgba(194,98,42,.14);--known:#3f8f5a;--known-soft:rgba(63,143,90,.45);--learning:#d08a1e;--bar:rgba(253,248,242,.86)}
body.sepia{--bg:#F3E9D2;--ink:#3a2c1d;--soft:#5e4b36;--muted:#93806a;--line:rgba(58,44,29,.14);--card:#fbf4e4;--bar:rgba(243,233,210,.88)}
body.dark{--bg:#15110d;--ink:#efe5d8;--soft:#cdbfae;--muted:#97887a;--line:rgba(239,229,216,.12);--card:#211b15;--accent:#E39257;--accent-soft:rgba(227,146,87,.18);--known:#6cc08a;--known-soft:rgba(108,192,138,.45);--learning:#e8b04a;--bar:rgba(21,17,13,.86)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;padding:0;background:var(--bg);color:var(--ink)}
body{font-family:-apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%;transition:background .25s,color .25s}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.ar{font-family:var(--arfont);direction:rtl}
#bar{position:fixed;top:0;left:0;right:0;z-index:20;background:var(--bar);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-bottom:1px solid var(--line);padding:calc(env(safe-area-inset-top) + 6px) 12px 6px;display:flex;align-items:center;gap:8px}
#title{flex:1;display:flex;align-items:baseline;gap:8px;min-width:0;padding:6px 4px}
#title .ar{font-size:21px;font-weight:700;white-space:nowrap}
#title .en{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#title .caret{font-size:11px;color:var(--muted)}
.tool{min-width:40px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:600;color:var(--soft);position:relative}
.tool.on{background:var(--accent-soft);color:var(--accent)}
.tool svg{width:20px;height:20px}
.badge{position:absolute;top:1px;right:1px;min-width:17px;height:17px;border-radius:9px;background:var(--accent);color:#fff;font-size:10px;line-height:17px;padding:0 4px}
#prog{position:absolute;left:0;right:0;bottom:-1px;height:2px}
#prog i{display:block;height:100%;width:0;background:var(--accent);transition:width .15s}
#page{padding:calc(env(safe-area-inset-top) + 70px) 20px calc(env(safe-area-inset-bottom) + 40px);max-width:760px;margin:0 auto;transition:transform .22s ease,opacity .22s ease}
#page.out-next{transform:translateX(40%);opacity:0}
#page.out-prev{transform:translateX(-40%);opacity:0}
.head{text-align:center;margin:14px 0 26px}
.head .book{font-family:var(--arfont);font-size:34px;font-weight:700;direction:rtl}
.head .num{display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;margin:10px auto 6px;border-radius:50%;border:1.5px solid var(--accent);color:var(--accent);font-family:var(--arfont);font-size:30px}
.head .en{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.text{direction:rtl;text-align:right;font-family:var(--arfont);font-size:var(--size);line-height:2.05}
.verse{margin:0 0 .55em;scroll-margin-top:calc(env(safe-area-inset-top) + 72px);border-radius:10px;transition:background .6s}
.verse.flash{background:var(--accent-soft)}
.flow .verse{display:inline;margin:0}
.vn{display:inline-flex;align-items:center;justify-content:center;min-width:1.35em;height:1.35em;margin:0 .1em 0 .3em;border-radius:50%;background:var(--accent-soft);color:var(--accent);font-size:.5em;font-family:-apple-system,system-ui,sans-serif;font-weight:700;vertical-align:.35em;padding:0 .25em}
.w{border-radius:6px;padding:0 1px;transition:background .15s}
.w.on{background:var(--accent-soft);color:var(--accent)}
.marks .w.k-learning{text-decoration:underline dotted var(--learning);text-decoration-thickness:2px;text-underline-offset:.45em}
.marks .w.k-known{text-decoration:underline solid var(--known-soft);text-decoration-thickness:1.5px;text-underline-offset:.45em}
.w.saved{text-decoration:underline solid var(--accent)!important;text-decoration-thickness:2px!important;text-underline-offset:.45em!important}
.eng{display:none;direction:ltr;text-align:left;font-family:"Iowan Old Style","Palatino",Georgia,serif;font-size:max(15px,calc(var(--size) * .52));line-height:1.5;color:var(--soft);margin:.15em 0 .9em;padding:.4em .7em;border-left:2px solid var(--line)}
.english .eng,.verse.peek .eng{display:block}
.flow .eng{display:none!important}
.end{margin:34px 0 10px;padding:22px 18px;border-radius:18px;background:var(--card);border:1px solid var(--line);text-align:center}
.end h3{margin:0 0 4px;font-size:17px}
.end p{margin:0 0 14px;color:var(--muted);font-size:14px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 20px;border-radius:14px;background:var(--accent);color:#fff;font-weight:600;font-size:15px}
.btn.ghost{background:var(--accent-soft);color:var(--accent)}
.btn.wide{width:100%}
.btn:disabled{opacity:.5}
.navrow{display:flex;gap:10px;margin-top:12px}
.navrow .btn{flex:1}
.endwords{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:0 0 14px;direction:rtl}
.chip{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:13px;font-weight:600}
.chip.ar{font-family:var(--arfont);font-size:18px;font-weight:400}
#scrim{position:fixed;inset:0;background:rgba(0,0,0,.28);opacity:0;pointer-events:none;transition:opacity .2s;z-index:30}
#scrim.show{opacity:1;pointer-events:auto}
.sheet{position:fixed;left:0;right:0;bottom:0;z-index:40;background:var(--card);border-radius:22px 22px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.18);transform:translateY(105%);transition:transform .26s cubic-bezier(.2,.8,.2,1);max-height:78vh;overflow-y:auto;padding:8px 20px calc(env(safe-area-inset-bottom) + 20px);max-width:760px;margin:0 auto}
.sheet.show{transform:none}
.grab{width:38px;height:5px;border-radius:3px;background:var(--line);margin:4px auto 12px}
.sw-top{display:flex;align-items:center;justify-content:center;gap:12px}
.sw-word{font-family:var(--arfont);font-size:42px;line-height:1.5;direction:rtl}
.round{width:40px;height:40px;border-radius:50%;background:var(--accent-soft);color:var(--accent);display:inline-flex;align-items:center;justify-content:center;flex:none}
.round svg{width:20px;height:20px}
.sw-sub{text-align:center;color:var(--muted);font-size:13px;margin-top:-4px}
.sw-sub .ar{font-size:19px;color:var(--soft)}
.sw-gloss{text-align:center;font-size:19px;font-weight:600;margin:10px 0 12px;line-height:1.35}
.sw-gloss.none{font-weight:400;color:var(--muted);font-size:15px}
.chips{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:14px}
.info{border-top:1px solid var(--line);padding:12px 2px}
.info h4{margin:0 0 3px;font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:600}
.info .big{font-size:16px;line-height:1.4}
.info .big .ar{font-size:21px}
.info .small{font-size:13.5px;color:var(--soft);line-height:1.45;margin-top:2px}
.kin{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;direction:rtl}
.kin span{padding:4px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--line);font-size:13px}
.kin span .ar{font-size:18px;margin-left:5px}
.status{margin:2px 0 12px;text-align:center;font-size:13px;font-weight:600}
.status.known{color:var(--known)}.status.learning{color:var(--learning)}
.versepeek{font-family:"Iowan Old Style",Georgia,serif;font-size:15px;line-height:1.5;color:var(--soft);background:var(--bg);border-radius:12px;padding:10px 12px;margin-top:8px;display:none}
.versepeek.show{display:block}
.link{color:var(--accent);font-size:14px;font-weight:600;padding:6px 0}
#picker{position:fixed;inset:0;z-index:50;background:var(--bg);overflow-y:auto;transform:translateY(100%);transition:transform .28s cubic-bezier(.2,.8,.2,1);padding:calc(env(safe-area-inset-top) + 14px) 18px calc(env(safe-area-inset-bottom) + 30px)}
#picker.show{transform:none}
.pk-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.pk-top h2{margin:0;font-size:24px}
.pk-top .ar{font-size:22px;color:var(--soft)}
.overall{font-size:13px;color:var(--muted);margin:0 0 6px}
.meter{height:6px;border-radius:3px;background:var(--line);overflow:hidden;margin-bottom:16px}
.meter i{display:block;height:100%;background:var(--accent);border-radius:3px}
.resume{display:flex;align-items:center;justify-content:space-between;width:100%;padding:14px 16px;border-radius:16px;background:var(--accent);color:#fff;margin-bottom:18px;text-align:left}
.resume small{display:block;opacity:.85;font-size:12px}
.resume b{font-size:17px}
.resume .ar{font-size:22px}
.bk{border-bottom:1px solid var(--line)}
.bk-row{display:flex;align-items:center;width:100%;gap:12px;padding:13px 2px;text-align:left}
.bk-row .names{flex:1;min-width:0}
.bk-row .en{font-size:16px;font-weight:600}
.bk-row .sub{font-size:12px;color:var(--muted)}
.bk-row .ar{font-size:22px;color:var(--soft)}
.mini{width:46px;height:4px;border-radius:2px;background:var(--line);overflow:hidden}
.mini i{display:block;height:100%;background:var(--accent)}
.grid{display:none;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:8px;padding:2px 0 16px;direction:rtl}
.bk.open .grid{display:grid}
.cell{height:46px;border-radius:12px;background:var(--card);border:1px solid var(--line);font-weight:600;font-size:15px;display:flex;align-items:center;justify-content:center}
.cell.read{background:var(--accent-soft);color:var(--accent);border-color:transparent}
.cell.here{outline:2px solid var(--accent);outline-offset:1px}
.set-row{padding:12px 0;border-top:1px solid var(--line)}
.set-row:first-of-type{border-top:0}
.set-row h4{margin:0 0 8px;font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.seg{display:flex;background:var(--bg);border-radius:12px;padding:3px;gap:3px}
.seg button{flex:1;height:36px;border-radius:9px;font-size:14px;font-weight:600;color:var(--soft)}
.seg button.on{background:var(--card);color:var(--accent);box-shadow:0 1px 4px rgba(0,0,0,.12)}
.seg .ar{font-size:19px;font-weight:400}
.sizer{display:flex;align-items:center;gap:12px}
.sizer input{flex:1;accent-color:var(--accent)}
.sizer .a1{font-size:14px}.sizer .a2{font-size:22px}
.toggle{display:flex;align-items:center;justify-content:space-between;width:100%;font-size:15px}
.toggle .sw{width:48px;height:28px;border-radius:14px;background:var(--line);position:relative;transition:background .2s}
.toggle .sw::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.toggle.on .sw{background:var(--accent)}
.toggle.on .sw::after{transform:translateX(20px)}
.saved-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line)}
.saved-row .ar{font-size:24px}
.saved-row .meta{flex:1;min-width:0}
.saved-row .g{font-size:14px}
.saved-row .ref{font-size:12px;color:var(--muted)}
.saved-row .x{width:34px;height:34px;border-radius:50%;color:var(--muted);font-size:18px}
.empty{color:var(--muted);text-align:center;padding:18px 0;font-size:14px}
#toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 22px);transform:translate(-50%,30px);opacity:0;z-index:60;background:var(--ink);color:var(--bg);padding:11px 18px;border-radius:14px;font-size:14px;font-weight:600;transition:all .25s;max-width:88vw;text-align:center;pointer-events:none}
#toast.show{opacity:.95;transform:translate(-50%,0)}
#loading{position:fixed;inset:0;z-index:15;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;color:var(--muted);font-size:14px;background:var(--bg)}
#loading.show{display:flex}
.spin{width:30px;height:30px;border-radius:50%;border:3px solid var(--accent-soft);border-top-color:var(--accent);animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.hint{position:fixed;left:50%;top:45%;transform:translate(-50%,-50%);z-index:25;background:var(--ink);color:var(--bg);padding:14px 18px;border-radius:16px;font-size:15px;font-weight:600;text-align:center;opacity:0;pointer-events:none;transition:opacity .4s}
.hint.show{opacity:.92}
`;

/** The reader page. Runs inside the WebView, not in Scriptable: it is
 *  serialised with toString(), so it must not reach anything outside itself
 *  except BOOT, which the HTML defines before calling it. */
function pageMain(BOOT) {
  const BOOKS = BOOT.books;
  const FORMS = BOOT.forms;
  const POS = { verb: "Verb", noun: "Noun", adjective: "Adjective", participle: "Participle", proper_noun: "Name", particle: "Particle", other: "Word" };
  const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  const FONTS = {
    amiri: "'Amiri', 'Geeza Pro', serif",
    naskh: "'Noto Naskh Arabic', 'Geeza Pro', serif",
    scheherazade: "'Scheherazade New', 'Geeza Pro', serif",
  };

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const arNum = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d]);

  let S = Object.assign({}, BOOT.defaults, BOOT.settings || {});
  let read = BOOT.read || {};
  let saved = BOOT.saved || [];
  let roots = {};
  let deck = { forms: new Map(), roots: new Map() };
  let ch = null;            // the chapter on screen: {b, c, verses, tags}
  let place = BOOT.place || null;
  let busy = false;
  // A chapter only counts as read once its end has come into view and it has
  // been open long enough to have been read — not the moment a short one opens.
  let renderedAt = 0;
  let readCheck = null;

  // ------------------------------------------------------------- bridge

  function ping(path) {
    const f = document.createElement("iframe");
    f.style.display = "none";
    f.src = "wazn://" + path;
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 120);
  }

  function toast(text, ms) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove("show"), ms || 2400);
  }

  // ------------------------------------------------------------- Arabic

  const MARKS = /[\u064B-\u0652\u0670]/g;
  function fold(s) {
    return String(s || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .trim();
  }
  function rootFold(r) {
    return fold(r).replace(/[ءأإآؤئ]/g, "ا").replace(/[\s-]/g, "");
  }

  /** The word as the vowel setting asks for it. "endings" keeps only the
   *  marks on the last letter (and on the letter before a final alif, where
   *  tanween sits: كاهِنًا), plus every shadda. */
  function voweled(word) {
    if (S.vowels === "all") return word;
    if (S.vowels === "none") return word.replace(MARKS, "");
    const chars = Array.from(word);
    const isMark = (c) => /[\u064B-\u0652\u0670]/.test(c);
    const isLetter = (c) => /[\u0621-\u064A\u0671-\u06D3]/.test(c);
    let last = -1;
    for (let i = chars.length - 1; i >= 0; i--) if (isLetter(chars[i])) { last = i; break; }
    let keepFrom = last;
    if (last > 0 && /[اى]/.test(chars[last])) {
      for (let i = last - 1; i >= 0; i--) if (isLetter(chars[i])) { keepFrom = i; break; }
    }
    return chars.filter((c, i) => !isMark(c) || i > keepFrom || c === "\u0651").join("");
  }

  // ------------------------------------------------------------- deck

  function setDeck(cards) {
    const forms = new Map();
    const byRoot = new Map();
    for (const c of cards || []) {
      if (c.word_type === "sentence") continue;
      const status = c.learning_stage === "graduated" && !c.intensive_day ? "known" : "learning";
      const spellings = String(c.word || "").split("/").concat(String(c.word_voweled || "").split("/"));
      for (const sp of spellings) {
        const k = fold(sp);
        if (!k) continue;
        for (const key of [k, k.replace(/^ال/, "")]) {
          if (forms.get(key) !== "known") forms.set(key, status);
        }
      }
      const r = rootFold(c.root);
      if (r) {
        if (!byRoot.has(r)) byRoot.set(r, []);
        byRoot.get(r).push(c);
      }
    }
    deck = { forms, roots: byRoot };
  }

  function tagOf(k) {
    if (!ch) return null;
    const t = ch.tags[k];
    if (t) return { tag: t, via: null };
    const m = /^([وف])[\u064B-\u0652]*(.+)$/.exec(k);
    if (m && ch.tags[m[2]]) return { tag: ch.tags[m[2]], via: m[1] };
    return null;
  }

  function statusOf(k, found) {
    const keys = [fold(k)];
    const bare = keys[0].replace(/^[وفبل]/, "");
    keys.push(bare, bare.replace(/^ال/, ""), keys[0].replace(/^ال/, ""));
    if (found && found.tag[1]) keys.unshift(fold(found.tag[1]));
    for (const key of keys) {
      const s = key && deck.forms.get(key);
      if (s) return s;
    }
    return null;
  }

  // ------------------------------------------------------------- look

  function applySettings() {
    const b = document.body;
    const dark = S.theme === "dark" || (S.theme === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    b.classList.toggle("dark", dark);
    b.classList.toggle("sepia", S.theme === "sepia");
    b.style.setProperty("--size", S.size + "px");
    b.style.setProperty("--arfont", FONTS[S.font] || FONTS.amiri);
    const text = $("#text");
    if (text) {
      text.classList.toggle("english", !!S.english);
      text.classList.toggle("flow", S.layout === "flow");
      text.classList.toggle("marks", !!S.marks);
    }
    $("#enBtn").classList.toggle("on", !!S.english);
    renderSettings();
  }

  function saveSettings() {
    applySettings();
    ping("settings?json=" + encodeURIComponent(JSON.stringify(S)));
  }

  // ------------------------------------------------------------- chapter

  const bookIndex = (code) => BOOKS.findIndex((b) => b[0] === code);
  const bookOf = (code) => BOOKS[bookIndex(code)];

  function neighbour(b, c, dir) {
    const i = bookIndex(b);
    if (dir > 0) {
      if (c < BOOKS[i][3]) return { b, c: c + 1 };
      if (i < BOOKS.length - 1) return { b: BOOKS[i + 1][0], c: 1 };
    } else {
      if (c > 1) return { b, c: c - 1 };
      if (i > 0) return { b: BOOKS[i - 1][0], c: BOOKS[i - 1][3] };
    }
    return null;
  }
  const label = (p) => bookOf(p.b)[1] + " " + p.c;
  const labelAr = (p) => bookOf(p.b)[2] + " " + arNum(p.c);

  function renderChapter(data, verse) {
    ch = data;
    const book = bookOf(data.b);
    $("#tAr").textContent = labelAr(data);
    $("#tEn").textContent = label(data);
    let wi = 0;
    const parts = [];
    parts.push('<div class="head"><div class="book">' + esc(book[2]) + '</div><div class="num">' + arNum(data.c) +
      '</div><div class="en">' + esc(book[1]) + " · Chapter " + data.c + "</div></div>");
    parts.push('<div id="text" class="text">');
    for (const v of data.verses) {
      parts.push('<p class="verse" id="v' + v.v + '" data-v="' + v.v + '"><span class="vn" data-vn="' + v.v + '">' + arNum(v.v) + "</span> ");
      for (const tok of tokens(v.a)) {
        if (!tok.w) { parts.push(tok.t === "—" ? "—" : " "); continue; }
        const found = tagOf(tok.k);
        const st = statusOf(tok.k, found);
        const isSaved = saved.some((s) => s.surface === tok.k);
        parts.push('<span class="w' + (st ? " k-" + st : "") + (isSaved ? " saved" : "") + '" data-i="' + (wi++) +
          '" data-k="' + esc(tok.k) + '" data-v="' + v.v + '">' + esc(voweled(tok.t)) + "</span>");
      }
      parts.push('<span class="eng">' + esc(v.e) + "</span></p> ");
    }
    parts.push("</div>");
    parts.push('<div class="end" id="end"></div>');
    $("#page").innerHTML = parts.join("");
    renderEnd();
    applySettings();
    $("#loading").classList.remove("show");
    busy = false;
    const target = verse && verse > 1 ? document.getElementById("v" + verse) : null;
    if (target) {
      target.scrollIntoView({ block: "start" });
      target.classList.add("flash");
      setTimeout(() => target.classList.remove("flash"), 1400);
    } else {
      window.scrollTo(0, 0);
    }
    place = { b: data.b, c: data.c, v: verse || 1 };
    renderedAt = Date.now();
    clearTimeout(readCheck);
    readCheck = setTimeout(onScroll, 21000);
    ping("pos?b=" + data.b + "&c=" + data.c + "&v=" + (verse || 1));
    onScroll();
    renderPicker();
  }

  function renderEnd() {
    if (!ch) return;
    const here = saved.filter((s) => s.b === ch.b && s.c === ch.c);
    const next = neighbour(ch.b, ch.c, 1);
    const prev = neighbour(ch.b, ch.c, -1);
    let h = '<h3>End of ' + esc(label(ch)) + "</h3>";
    if (here.length) {
      h += "<p>You saved " + here.length + " word" + (here.length === 1 ? "" : "s") + " in this chapter.</p>";
      h += '<div class="endwords">' + here.map((s) => '<span class="chip ar">' + esc(s.word) + "</span>").join("") + "</div>";
      h += '<button class="btn wide" data-act="add-chapter">Add ' + (here.length === 1 ? "it" : "all " + here.length) + " to the " + esc(BOOT.deckTitle) + " deck</button>";
    } else {
      h += "<p>" + (read[ch.b + " " + ch.c] ? "Chapter read ✓" : "Well done.") + "</p>";
    }
    h += '<div class="navrow">';
    if (prev) h += '<button class="btn ghost" data-go="' + prev.b + "|" + prev.c + '">→ ' + esc(label(prev)) + "</button>";
    if (next) h += '<button class="btn' + (here.length ? " ghost" : "") + '" data-go="' + next.b + "|" + next.c + '">' + esc(label(next)) + " ←</button>";
    h += "</div>";
    $("#end").innerHTML = h;
  }

  function go(p, verse, dir) {
    if (!p || busy) return;
    busy = true;
    closeSheets();
    $("#picker").classList.remove("show");
    const pg = $("#page");
    pg.classList.add(dir < 0 ? "out-prev" : "out-next");
    setTimeout(() => {
      pg.classList.remove("out-next", "out-prev");
      $("#loadingText").textContent = "Opening " + label(p) + "…";
      $("#loading").classList.add("show");
      ping("go?b=" + p.b + "&c=" + p.c + "&v=" + (verse || 1));
      // Never leave the spinner up for good if the answer is lost.
      clearTimeout(go.timer);
      go.timer = setTimeout(() => { if (busy) window.showError("That's taking too long — check the connection and try again"); }, 25000);
    }, dir ? 180 : 0);
  }

  // Called from Scriptable.
  window.showChapter = (data) => {
    renderChapter(data, data.v || 1);
  };
  window.showError = (msg) => {
    busy = false;
    $("#loading").classList.remove("show");
    toast(msg, 4000);
    if (!ch) openPicker();
  };
  window.updateTags = (b, c, tags) => {
    if (!ch || ch.b !== b || ch.c !== c) return;
    ch.tags = tags;
    restyleWords();
  };
  window.setDeckCards = (cards) => { setDeck(cards); restyleWords(); };
  window.setRoots = (rows) => {
    roots = {};
    for (const [r, m] of rows) roots[rootFold(r)] = m;
  };
  window.addResult = (res) => {
    if (res.queued) {
      toast("No signal — they'll be added when you're back online", 3600);
    } else {
      const added = res.added || 0;
      const held = res.held || 0;
      toast(added ? "Added " + added + " to " + BOOT.deckTitle + (held ? " · " + held + " already in your cards" : "") : "Already in your cards", 3000);
    }
    const sent = new Set(res.surfaces || []);
    saved = saved.filter((s) => !sent.has(s.surface + "@" + s.b + s.c));
    persistSaved();
    restyleWords();
    renderEnd();
    renderSaved();
  };
  window.dlProgress = (done, total, msg) => {
    const el = $("#dl");
    if (!el) return;
    el.disabled = done < total;
    el.textContent = msg || (done < total ? "Downloading… " + Math.round((done / total) * 100) + "%" : "Downloaded ✓");
  };
  window.snapshot = () => ({ place, settings: S, saved });

  function restyleWords() {
    if (!ch) return;
    for (const el of document.querySelectorAll(".w")) {
      const k = el.dataset.k;
      const st = statusOf(k, tagOf(k));
      el.classList.remove("k-known", "k-learning");
      if (st) el.classList.add("k-" + st);
      el.classList.toggle("saved", saved.some((s) => s.surface === k));
    }
  }

  // ------------------------------------------------------------- word sheet

  let current = null;

  function openWord(el) {
    document.querySelectorAll(".w.on").forEach((x) => x.classList.remove("on"));
    el.classList.add("on");
    const k = el.dataset.k;
    const v = Number(el.dataset.v);
    const found = tagOf(k);
    const t = found ? found.tag : null;          // [root, lemma, pos, form, gloss]
    const verse = ch.verses.find((x) => x.v === v);
    current = {
      surface: k,
      b: ch.b, c: ch.c, v,
      word: (t && t[1]) || k,
      word_voweled: (t && t[1]) || k,
      english: (t && t[4]) || null,
      root: (t && t[0]) || null,
      word_type: (t && t[2]) || null,
      verb_form: (t && t[3]) || null,
    };
    const head = current.word;
    let h = '<div class="grab"></div><div class="sw-top"><span class="sw-word">' + esc(head) +
      '</span><button class="round" data-act="speak" aria-label="Listen">' + SPEAKER + "</button></div>";
    if (head !== k) h += '<div class="sw-sub">In the text: <span class="ar">' + esc(k) + "</span>" + (found && found.via ? " (" + (found.via === "و" ? "وَ “and”" : "فَ “so”") + " + word)" : "") + "</div>";
    if (t && t[4]) h += '<div class="sw-gloss">' + esc(t[4]) + "</div>";
    else h += '<div class="sw-gloss none">' + (t ? "No English yet for this word." : "This word isn't tagged yet.") + "</div>";

    const chips = [];
    if (t && t[0]) chips.push('<span class="chip ar">' + esc(t[0]) + "</span>");
    if (t && t[3]) chips.push('<span class="chip">Form ' + esc(t[3]) + "</span>");
    if (t && t[2]) chips.push('<span class="chip">' + esc(POS[t[2]] || t[2]) + "</span>");
    if (chips.length) h += '<div class="chips">' + chips.join("") + "</div>";

    const st = statusOf(k, found);
    if (st) h += '<div class="status ' + st + '">' + (st === "known" ? "✓ You know this one" : "In your cards · still learning") + "</div>";

    const isSaved = saved.some((s) => s.surface === k);
    h += '<button class="btn wide' + (isSaved ? " ghost" : "") + '" data-act="toggle-save">' + (isSaved ? "★ Saved — tap to unsave" : "☆ Save this word") + "</button>";

    if (t && t[0]) {
      const meaning = roots[rootFold(t[0])];
      h += '<div class="info"><h4>Root</h4><div class="big"><span class="ar">' + esc(t[0]) + "</span>" + (meaning ? " — " + esc(meaning) : "") + "</div>";
      const kin = (deck.roots.get(rootFold(t[0])) || []).filter((c) => fold(c.word) !== fold(head)).slice(0, 6);
      if (kin.length) {
        h += '<div class="small">Same root in your cards:</div><div class="kin">' +
          kin.map((c) => '<span><span class="ar">' + esc(String(c.word_voweled || c.word).split("/")[0]) + "</span>" + esc(c.english || "") + "</span>").join("") + "</div>";
      }
      h += "</div>";
    }
    if (t && t[3] && FORMS[t[3]]) {
      const f = FORMS[t[3]];
      h += '<div class="info"><h4>Form ' + esc(t[3]) + '</h4><div class="big"><span class="ar">' + esc(f[0]) + "</span> — " + esc(f[1]) + '</div><div class="small">' + esc(f[2]) + "</div></div>";
    }
    if (verse) {
      h += '<div class="info"><button class="link" data-act="peek">Verse ' + v + " in English ▾</button>" +
        '<div class="versepeek' + (t && t[4] ? "" : " show") + '" id="peek">' + esc(verse.e) + "</div></div>";
    }
    $("#wordSheet").innerHTML = h;
    openSheet("#wordSheet");
    if (current) say(head);
  }

  function toggleSave() {
    if (!current) return;
    const i = saved.findIndex((s) => s.surface === current.surface);
    if (i >= 0) saved.splice(i, 1);
    else saved.push(Object.assign({}, current, { at: Date.now() }));
    persistSaved();
    restyleWords();
    renderEnd();
    const btn = document.querySelector('[data-act="toggle-save"]');
    const now = i < 0;
    btn.classList.toggle("ghost", now);
    btn.textContent = now ? "★ Saved — tap to unsave" : "☆ Save this word";
    if (now) toast("Saved · add it from the ★ list or the end of the chapter", 2200);
  }

  function persistSaved() {
    const n = saved.length;
    const badge = $("#savedN");
    badge.textContent = n;
    badge.style.display = n ? "" : "none";
    ping("saved?json=" + encodeURIComponent(JSON.stringify(saved)));
  }

  function addWords(list) {
    if (!list.length) return;
    ping("add?json=" + encodeURIComponent(JSON.stringify(list)));
    toast("Adding…", 1500);
  }

  // ------------------------------------------------------------- speech

  let voice = null;
  function pickVoice() {
    if (voice || !window.speechSynthesis) return voice;
    const vs = speechSynthesis.getVoices() || [];
    voice = vs.find((v) => v.lang === "ar-SA") || vs.find((v) => String(v.lang).indexOf("ar") === 0) || null;
    return voice;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function say(text) {
    if (!text) return;
    try {
      if (!window.speechSynthesis) throw new Error("none");
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ar-SA";
      u.rate = 0.8;
      const v = pickVoice();
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) {
      ping("speak?text=" + encodeURIComponent(text));
    }
  }
  const SPEAKER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.6 8.6a5 5 0 0 1 0 6.8"/><path d="M19 5.2a9 9 0 0 1 0 13.6"/></svg>';

  // ------------------------------------------------------------- sheets

  function openSheet(sel) {
    for (const s of document.querySelectorAll(".sheet")) if ("#" + s.id !== sel) s.classList.remove("show");
    $(sel).classList.add("show");
    $(sel).scrollTop = 0;
    $("#scrim").classList.add("show");
  }
  function closeSheets() {
    for (const s of document.querySelectorAll(".sheet")) s.classList.remove("show");
    $("#scrim").classList.remove("show");
    document.querySelectorAll(".w.on").forEach((x) => x.classList.remove("on"));
    current = null;
  }

  function renderSaved() {
    let h = '<div class="grab"></div><h3 style="margin:0 0 4px">Saved words</h3>';
    if (!saved.length) {
      h += '<div class="empty">Nothing saved yet. Tap a word, then ☆ Save.</div>';
    } else {
      h += '<p style="margin:0 0 10px;color:var(--muted);font-size:14px">They go into your “' + esc(BOOT.deckTitle) + '” deck, waiting in Learn.</p>';
      h += '<button class="btn wide" data-act="add-all">Add all ' + saved.length + " to the deck</button>";
      saved.forEach((s, i) => {
        h += '<div class="saved-row"><span class="ar">' + esc(s.word) + '</span><div class="meta"><div class="g">' + esc(s.english || "—") +
          '</div><div class="ref">' + esc(bookOf(s.b)[1] + " " + s.c + ":" + s.v) + '</div></div><button class="x" data-unsave="' + i + '">✕</button></div>';
      });
    }
    $("#savedSheet").innerHTML = h;
  }

  function seg(key, opts) {
    return '<div class="seg">' + opts.map((o) => '<button class="' + (String(S[key]) === String(o[0]) ? "on" : "") + (o[2] ? " " + o[2] : "") +
      '" data-set="' + key + '" data-val="' + o[0] + '">' + o[1] + "</button>").join("") + "</div>";
  }
  function renderSettings() {
    const el = $("#setSheet");
    if (!el) return;
    el.innerHTML = '<div class="grab"></div>' +
      '<div class="set-row"><h4>Text size</h4><div class="sizer"><span class="a1 ar">أ</span><input id="size" type="range" min="20" max="48" step="1" value="' + S.size + '"><span class="a2 ar">أ</span></div></div>' +
      '<div class="set-row"><h4>Typeface</h4>' + seg("font", [["amiri", "أميري", "ar amiri"], ["naskh", "نسخ", "ar naskh"], ["scheherazade", "شهرزاد", "ar sch"]]) + "</div>" +
      '<div class="set-row"><h4>Page</h4>' + seg("theme", [["auto", "Auto"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"]]) + "</div>" +
      '<div class="set-row"><h4>Vowel marks</h4>' + seg("vowels", [["all", "All"], ["endings", "Endings"], ["none", "None"]]) + "</div>" +
      '<div class="set-row"><h4>Layout</h4>' + seg("layout", [["verses", "Verse by verse"], ["flow", "Paragraph"]]) + "</div>" +
      '<div class="set-row"><button class="toggle' + (S.marks ? " on" : "") + '" data-toggle="marks"><span>Underline words in my cards</span><span class="sw"></span></button></div>' +
      '<div class="set-row"><h4>Offline</h4><button class="btn ghost wide" id="dl" data-act="download">Download the whole book</button></div>';
    el.querySelectorAll(".amiri").forEach((b) => (b.style.fontFamily = FONTS.amiri));
    el.querySelectorAll(".naskh").forEach((b) => (b.style.fontFamily = FONTS.naskh));
    el.querySelectorAll(".sch").forEach((b) => (b.style.fontFamily = FONTS.scheherazade));
    const size = $("#size");
    size.oninput = () => { S.size = Number(size.value); document.body.style.setProperty("--size", S.size + "px"); };
    size.onchange = () => saveSettings();
  }

  // ------------------------------------------------------------- picker

  function readCount(code) {
    const b = bookOf(code);
    let n = 0;
    for (let c = 1; c <= b[3]; c++) if (read[code + " " + c]) n++;
    return n;
  }

  function renderPicker() {
    const total = BOOKS.reduce((n, b) => n + b[3], 0);
    const done = Object.keys(read).length;
    const pct = Math.round((done / total) * 100);
    let h = '<div class="pk-top"><div><h2>Book of Mormon</h2><span class="ar">كِتابُ مورْمون</span></div>' +
      (ch ? '<button class="btn ghost" data-act="close-picker" style="height:38px;padding:0 16px">Done</button>' : "") + "</div>";
    h += '<p class="overall">' + done + " of " + total + " chapters read · " + pct + "%</p>";
    h += '<div class="meter"><i style="width:' + Math.max(pct, done ? 1 : 0) + '%"></i></div>';
    if (place && ch) {
      h += '<button class="resume" data-act="close-picker"><span><small>Keep reading</small><b>' + esc(label(place)) + (place.v > 1 ? ":" + place.v : "") +
        '</b></span><span class="ar">' + esc(labelAr(place)) + "</span></button>";
    }
    const openCode = place ? place.b : BOOKS[0][0];
    for (const b of BOOKS) {
      const n = readCount(b[0]);
      h += '<div class="bk' + (b[0] === openCode ? " open" : "") + '" data-bk="' + b[0] + '"><button class="bk-row" data-act="book"><span class="names"><div class="en">' + esc(b[1]) +
        '</div><div class="sub">' + b[3] + " chapter" + (b[3] === 1 ? "" : "s") + (n ? " · " + n + " read" : "") + '</div></span><span class="mini"><i style="width:' +
        Math.round((n / b[3]) * 100) + '%"></i></span><span class="ar">' + esc(b[2]) + '</span></button><div class="grid">';
      for (let c = 1; c <= b[3]; c++) {
        const cls = (read[b[0] + " " + c] ? " read" : "") + (place && place.b === b[0] && place.c === c ? " here" : "");
        h += '<button class="cell' + cls + '" data-go="' + b[0] + "|" + c + '">' + c + "</button>";
      }
      h += "</div></div>";
    }
    $("#picker").innerHTML = h;
  }

  function openPicker() {
    renderPicker();
    $("#picker").classList.add("show");
    $("#picker").scrollTop = 0;
    // Only scroll to the open book when it would otherwise be off screen.
    const open = $("#picker .bk.open");
    if (open && open.offsetTop > innerHeight * 0.55) setTimeout(() => { $("#picker").scrollTop = open.offsetTop - 90; }, 60);
  }

  // ------------------------------------------------------------- scroll

  let posTimer = null;
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      $("#prog i").style.width = (max > 0 ? Math.min(100, (scrollY / max) * 100) : 100) + "%";
      clearTimeout(posTimer);
      posTimer = setTimeout(savePosition, 500);
      const end = $("#end");
      if (ch && end && end.getBoundingClientRect().top < innerHeight && Date.now() - renderedAt > 20000 && !read[ch.b + " " + ch.c]) {
        read[ch.b + " " + ch.c] = Date.now();
        ping("read?b=" + ch.b + "&c=" + ch.c);
        renderEnd();
        toast("Chapter read ✓  +" + BOOT.xpPerChapter + " XP", 2200);
      }
    });
  }
  function savePosition() {
    if (!ch || busy) return;
    const top = 80;
    let v = 1;
    for (const el of document.querySelectorAll(".verse")) {
      if (el.getBoundingClientRect().bottom > top) { v = Number(el.dataset.v); break; }
    }
    if (place && place.b === ch.b && place.c === ch.c && place.v === v) return;
    place = { b: ch.b, c: ch.c, v };
    ping("pos?b=" + ch.b + "&c=" + ch.c + "&v=" + v);
  }

  // ------------------------------------------------------------- input

  // Swipe right (finger travels left to right) turns to the next chapter,
  // as in an Arabic book; swipe left goes back.
  let touch = null;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1 || $("#picker").classList.contains("show")) { touch = null; return; }
    if (e.target.closest(".sheet")) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!touch || !ch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    const quick = Date.now() - touch.t < 700;
    touch = null;
    if (quick && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6) {
      const dir = dx > 0 ? 1 : -1;
      const p = neighbour(ch.b, ch.c, dir);
      if (p) go(p, 1, dir);
      else toast(dir > 0 ? "That's the last chapter" : "That's the first chapter");
    }
  }, { passive: true });

  document.addEventListener("click", (e) => {
    const t = e.target;
    const w = t.closest(".w");
    if (w) { openWord(w); return; }
    const vn = t.closest("[data-vn]");
    if (vn) { vn.closest(".verse").classList.toggle("peek"); return; }
    const goEl = t.closest("[data-go]");
    if (goEl) {
      const [b, c] = goEl.dataset.go.split("|");
      const p = { b, c: Number(c) };
      if (ch && ch.b === p.b && ch.c === p.c) { $("#picker").classList.remove("show"); return; }
      const dir = ch ? (bookIndex(p.b) * 100 + p.c > bookIndex(ch.b) * 100 + ch.c ? 1 : -1) : 0;
      go(p, 1, goEl.closest("#picker") ? 0 : dir);
      return;
    }
    const setEl = t.closest("[data-set]");
    if (setEl) {
      const key = setEl.dataset.set;
      S[key] = setEl.dataset.val;
      if (key === "vowels" || key === "layout") { if (ch) renderChapter(ch, place && place.v); }
      saveSettings();
      return;
    }
    const tg = t.closest("[data-toggle]");
    if (tg) { S[tg.dataset.toggle] = !S[tg.dataset.toggle]; saveSettings(); return; }
    const un = t.closest("[data-unsave]");
    if (un) { saved.splice(Number(un.dataset.unsave), 1); persistSaved(); restyleWords(); renderEnd(); renderSaved(); return; }
    const bk = t.closest("[data-act='book']");
    if (bk) { bk.parentElement.classList.toggle("open"); return; }
    const act = t.closest("[data-act]");
    if (!act) return;
    switch (act.dataset.act) {
      case "speak": if (current) say(current.word); break;
      case "toggle-save": toggleSave(); break;
      case "peek": $("#peek").classList.toggle("show"); break;
      case "close-picker": $("#picker").classList.remove("show"); break;
      case "add-chapter": addWords(saved.filter((s) => s.b === ch.b && s.c === ch.c)); break;
      case "add-all": addWords(saved.slice()); break;
      case "download": act.disabled = true; act.textContent = "Starting…"; ping("download"); break;
    }
  });

  $("#title").onclick = openPicker;
  $("#enBtn").onclick = () => { S.english = !S.english; saveSettings(); };
  $("#aaBtn").onclick = () => { renderSettings(); openSheet("#setSheet"); };
  $("#savedBtn").onclick = () => { renderSaved(); openSheet("#savedSheet"); };
  $("#scrim").onclick = closeSheets;
  addEventListener("scroll", onScroll, { passive: true });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applySettings); } catch (e) { /* older WebKit: Auto follows on the next launch */ }

  // ------------------------------------------------------------- start

  setDeck(BOOT.deck);
  window.setRoots(BOOT.roots || []);
  persistSaved();
  applySettings();
  if (BOOT.chapter) {
    renderChapter(BOOT.chapter, BOOT.chapter.v || 1);
    if (BOOT.firstSwipeHint) {
      const hint = $("#hint");
      hint.classList.add("show");
      setTimeout(() => hint.classList.remove("show"), 2600);
    }
  } else {
    renderPicker();
    $("#picker").classList.add("show");
    if (BOOT.error) toast(BOOT.error, 4000);
  }
}

/** The whole page, ready for WebView.loadHTML. */
function buildHTML(boot) {
  const data = Object.assign({ books: BOOKS, forms: FORMS, defaults: DEFAULT_SETTINGS }, boot);
  const fonts = "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Noto+Naskh+Arabic:wght@400;700&family=Scheherazade+New:wght@400;700&display=swap";
  const book = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">`;
  return `<!doctype html><html lang="ar"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${fonts}">
<style>${PAGE_CSS}</style></head><body>
<header id="bar">
  <button id="title"><span class="ar" id="tAr">كِتابُ مورْمون</span><span class="en" id="tEn"></span><span class="caret">▾</span></button>
  <button class="tool" id="enBtn" aria-label="English">EN</button>
  <button class="tool" id="savedBtn" aria-label="Saved words">${book}<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg><span class="badge" id="savedN"></span></button>
  <button class="tool" id="aaBtn" aria-label="Settings">Aa</button>
  <div id="prog"><i></i></div>
</header>
<main id="page"></main>
<div id="loading"><div class="spin"></div><div id="loadingText">Opening…</div></div>
<div id="scrim"></div>
<section class="sheet" id="wordSheet"></section>
<section class="sheet" id="setSheet"></section>
<section class="sheet" id="savedSheet"></section>
<section id="picker"></section>
<div id="toast"></div>
<div class="hint" id="hint">Swipe right → next chapter<br>Tap any word</div>
<script>
${lookupKey.toString()}
${tokens.toString()}
(${pageMain.toString()})(${scriptJSON(data)});
</script></body></html>`;
}

// ---- page (end) ----

// ------------------------------------------------------------- storage

const local = FileManager.local();
const DIR = local.joinPath(local.documentsDirectory(), "wazn-bom");
if (!local.fileExists(DIR)) local.createDirectory(DIR, true);

// Where you are and what you've read follows you between devices when iCloud
// is on; everything else (the text, its tags) stays on this phone.
function cloud() {
  try {
    const fm = FileManager.iCloud();
    fm.documentsDirectory();
    return fm;
  } catch (e) {
    return null;
  }
}

function readJSON(fm, path) {
  try {
    if (!fm.fileExists(path)) return null;
    return JSON.parse(fm.readString(path));
  } catch (e) {
    return null;
  }
}
function writeJSON(fm, path, value) {
  try {
    fm.writeString(path, JSON.stringify(value));
  } catch (e) {
    /* a cache that can't be written is just a slower next launch */
  }
}
const localPath = (name) => local.joinPath(DIR, name);

async function readState() {
  const mine = readJSON(local, localPath("state.json"));
  const ic = cloud();
  let theirs = null;
  if (ic) {
    const p = ic.joinPath(ic.documentsDirectory(), "wazn-bom-state.json");
    try {
      if (ic.fileExists(p)) {
        if (!ic.isFileDownloaded(p)) await ic.downloadFileFromiCloud(p);
        theirs = readJSON(ic, p);
      }
    } catch (e) {
      theirs = null;
    }
  }
  const pick = theirs && (!mine || (theirs.at || 0) > (mine.at || 0)) ? theirs : mine;
  return Object.assign({ place: null, settings: {}, read: {}, saved: [], addQueue: [], xpPending: {}, hinted: false }, pick || {});
}

function writeState(state) {
  state.at = Date.now();
  writeJSON(local, localPath("state.json"), state);
  const ic = cloud();
  if (ic) writeJSON(ic, ic.joinPath(ic.documentsDirectory(), "wazn-bom-state.json"), state);
}

function isoDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ------------------------------------------------------------------ auth

async function credentials(promptIfMissing) {
  if (Keychain.contains(KEY_EMAIL) && Keychain.contains(KEY_PASSWORD)) {
    return { email: Keychain.get(KEY_EMAIL), password: Keychain.get(KEY_PASSWORD) };
  }
  if (!promptIfMissing) return null;
  const a = new Alert();
  a.title = "Sign in to Wazn";
  a.message = "Your Book of Mormon text is kept in your Wazn account. Stored in the iOS Keychain on this device only.";
  a.addTextField("Email", DEFAULT_EMAIL);
  a.addSecureTextField("Password");
  a.addAction("Sign in");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;
  const email = a.textFieldValue(0).trim();
  const password = a.textFieldValue(1);
  if (!email || !password) return null;
  Keychain.set(KEY_EMAIL, email);
  Keychain.set(KEY_PASSWORD, password);
  return { email, password };
}

let tokenPromise = null;
/** An access token, reused from the Keychain while it has a few minutes left. */
function getToken(promptIfMissing) {
  if (!tokenPromise) {
    tokenPromise = (async () => {
      try {
        if (Keychain.contains(KEY_SESSION)) {
          const s = JSON.parse(Keychain.get(KEY_SESSION));
          if (s && s.token && s.exp - Date.now() > 5 * 60 * 1000) return s.token;
        }
      } catch (e) { /* sign in afresh */ }
      const creds = await credentials(promptIfMissing);
      if (!creds) return null;
      const req = new Request(`${SUPABASE_URL}/auth/v1/token?grant_type=password`);
      req.method = "POST";
      req.headers = { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" };
      req.body = JSON.stringify({ email: creds.email, password: creds.password });
      const res = await req.loadJSON();
      if (!res || !res.access_token) {
        if (promptIfMissing) {
          Keychain.remove(KEY_PASSWORD);
        }
        return null;
      }
      Keychain.set(KEY_SESSION, JSON.stringify({ token: res.access_token, exp: Date.now() + (res.expires_in || 3600) * 1000 }));
      return res.access_token;
    })().catch(() => null);
  }
  return tokenPromise.then((t) => {
    if (!t) tokenPromise = null;
    return t;
  });
}

function forgetSession() {
  tokenPromise = null;
  if (Keychain.contains(KEY_SESSION)) Keychain.remove(KEY_SESSION);
}

/** A REST call with the signed-in token; one fresh sign-in on a 401. */
async function rest(path, opts = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getToken(false);
    if (!token) throw new Error("Not signed in");
    const req = new Request(`${SUPABASE_URL}/rest/v1/${path}`);
    req.method = opts.method || "GET";
    req.headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    if (opts.body !== undefined) req.body = JSON.stringify(opts.body);
    req.timeoutInterval = opts.timeout || 20;
    const text = await req.loadString();
    const status = req.response ? Number(req.response.statusCode) : 0;
    if (status === 401 && attempt === 0) { forgetSession(); continue; }
    if (!(status >= 200 && status < 300)) throw new Error(`HTTP ${status}`);
    return text ? JSON.parse(text) : null;
  }
  throw new Error("Not signed in");
}

// ------------------------------------------------------------------ data

const enc = encodeURIComponent;

async function fetchVerses(b, c) {
  const rows = await rest(`private_texts?select=verses&work=eq.bom&book_code=eq.${enc(b)}&chapter=eq.${c}`);
  if (!rows || !rows.length) throw new Error(`${b} ${c} isn't in your account`);
  return rows[0].verses;
}

/** Tags for a set of surfaces, as {surface: [root, lemma, pos, form, gloss]}. */
async function fetchTags(surfaces) {
  const out = {};
  for (let i = 0; i < surfaces.length; i += 90) {
    const list = surfaces.slice(i, i + 90).map((s) => `"${s.replace(/["\\]/g, "")}"`).join(",");
    const rows = await rest(`bible_word_tags?select=surface,root,lemma,pos,verb_form,gloss&tagged_at=not.is.null&surface=in.(${enc(list)})`);
    for (const r of rows || []) out[r.surface] = [r.root, r.lemma, r.pos, r.verb_form, r.gloss];
  }
  return out;
}

const chapterFile = (b, c) => localPath(`ch-${b}-${c}.json`);

/** A chapter from the phone, or from the account (and kept). */
async function chapterData(b, c, { refresh } = {}) {
  const kept = readJSON(local, chapterFile(b, c));
  if (kept && kept.verses && !refresh) return { b, c, verses: kept.verses, tags: kept.tags || {}, at: kept.at || 0 };
  const verses = kept && kept.verses ? kept.verses : await fetchVerses(b, c);
  const tags = await fetchTags(chapterSurfaces(verses));
  const data = { verses, tags, at: Date.now() };
  writeJSON(local, chapterFile(b, c), data);
  return { b, c, verses, tags, at: data.at };
}

async function deckCards() {
  const kept = readJSON(local, localPath("deck.json"));
  if (kept && Date.now() - kept.at < DECK_STALE_MS) return { cards: kept.cards, fresh: true };
  return { cards: kept ? kept.cards : [], fresh: false };
}
async function refreshDeck() {
  const cards = await rest("flashcards?select=word,word_voweled,root,english,learning_stage,intensive_day,word_type&limit=10000");
  writeJSON(local, localPath("deck.json"), { at: Date.now(), cards });
  return cards;
}

function keptRoots() {
  const kept = readJSON(local, localPath("roots.json"));
  return kept || { at: 0, rows: [] };
}
async function refreshRoots() {
  const rows = (await rest("root_meanings?select=root,meaning&limit=5000")).map((r) => [r.root, r.meaning]);
  writeJSON(local, localPath("roots.json"), { at: Date.now(), rows });
  return rows;
}

const neighbourOf = (b, c) => {
  const i = BOOKS.findIndex((x) => x[0] === b);
  if (c < BOOKS[i][3]) return { b, c: c + 1 };
  return i < BOOKS.length - 1 ? { b: BOOKS[i + 1][0], c: 1 } : null;
};

/** Everything for the offline copy: all chapters, then every tag. */
async function downloadAll(progress) {
  const total = BOOKS.reduce((n, b) => n + b[3], 0);
  let done = 0;
  const texts = {};
  for (let from = 0; from < total; from += 40) {
    const rows = await rest(`private_texts?select=book_code,chapter,verses&work=eq.bom&order=book_code,chapter&offset=${from}&limit=40`, { timeout: 60 });
    for (const r of rows) texts[`${r.book_code}|${r.chapter}`] = r.verses;
    progress(Math.min(Object.keys(texts).length, total) * 0.5, total);
  }
  const tags = {};
  for (let from = 0; ; from += 1000) {
    const rows = await rest(`bible_word_tags?select=surface,root,lemma,pos,verb_form,gloss&in_bom=eq.true&tagged_at=not.is.null&order=surface&offset=${from}&limit=1000`, { timeout: 60 });
    for (const r of rows) tags[r.surface] = [r.root, r.lemma, r.pos, r.verb_form, r.gloss];
    progress(total * 0.5 + Math.min(from / 20000, 0.45) * total, total);
    if (rows.length < 1000) break;
  }
  for (const key of Object.keys(texts)) {
    const [b, c] = key.split("|");
    const verses = texts[key];
    const t = {};
    for (const s of chapterSurfaces(verses)) if (tags[s]) t[s] = tags[s];
    writeJSON(local, chapterFile(b, Number(c)), { verses, tags: t, at: Date.now() });
    done++;
  }
  return done;
}

// ------------------------------------------------------------------ XP and saves

async function flushXp(state) {
  for (const day of Object.keys(state.xpPending || {}).sort()) {
    const amount = Number(state.xpPending[day]) || 0;
    if (amount <= 0) { delete state.xpPending[day]; continue; }
    try {
      const token = await getToken(false);
      if (!token) return;
      const req = new Request(`${SUPABASE_URL}/rest/v1/rpc/add_xp`);
      req.method = "POST";
      req.headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
      req.body = JSON.stringify({ amount, study_day: day });
      await req.loadString();
      const status = req.response ? Number(req.response.statusCode) : 0;
      if (status >= 200 && status < 300) delete state.xpPending[day];
      else return;
    } catch (e) {
      return;
    }
  }
}

/** Sends every queued word to the Book of Mormon deck. */
async function flushAdds(state) {
  const queue = state.addQueue || [];
  if (!queue.length) return { added: 0, held: 0, sent: [] };
  const words = queue.map((w) => ({
    word: w.word, word_voweled: w.word_voweled, english: w.english,
    root: w.root, word_type: w.word_type, verb_form: w.verb_form,
  }));
  const rows = await rest("rpc/save_reader_words", { method: "POST", body: { p_deck_title: DECK_TITLE, p_words: words }, timeout: 40 });
  state.addQueue = [];
  const added = (rows || []).filter((r) => r.status === "added").length;
  return { added, held: (rows || []).length - added, sent: queue };
}

// ------------------------------------------------------------------ widget

async function runWidget() {
  const state = await readState();
  const w = new ListWidget();
  const dark = Device.isUsingDarkAppearance();
  w.backgroundColor = new Color(dark ? "#15110d" : "#FDF8F2");
  const ink = new Color(dark ? "#efe5d8" : "#2B2118");
  const accent = new Color(dark ? "#E39257" : "#C2622A");
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}`;
  w.setPadding(14, 14, 12, 14);

  const top = w.addText("كِتابُ مورْمون");
  top.font = Font.semiboldSystemFont(12);
  top.textColor = accent;
  w.addSpacer(4);

  if (state.place) {
    const book = BOOKS.find((b) => b[0] === state.place.b) || BOOKS[0];
    const ar = w.addText(`${book[2]} ${String(state.place.c).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])}`);
    ar.font = Font.boldSystemFont(24);
    ar.textColor = ink;
    ar.minimumScaleFactor = 0.6;
    const en = w.addText(`${book[1]} ${state.place.c}:${state.place.v || 1}`);
    en.font = Font.systemFont(12);
    en.textColor = ink;
    en.textOpacity = 0.6;
  } else {
    const t = w.addText("Tap to start reading");
    t.font = Font.semiboldSystemFont(15);
    t.textColor = ink;
  }
  w.addSpacer();

  const total = BOOKS.reduce((n, b) => n + b[3], 0);
  const done = Object.keys(state.read || {}).length;
  const ctx = new DrawContext();
  ctx.size = new Size(240, 8);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const track = new Path();
  track.addRoundedRect(new Rect(0, 0, 240, 8), 4, 4);
  ctx.addPath(track);
  ctx.setFillColor(new Color(dark ? "#efe5d8" : "#2B2118", 0.12));
  ctx.fillPath();
  const fill = new Path();
  fill.addRoundedRect(new Rect(0, 0, Math.max(8, (240 * done) / total), 8), 4, 4);
  ctx.addPath(fill);
  ctx.setFillColor(accent);
  ctx.fillPath();
  const bar = w.addImage(ctx.getImage());
  bar.imageSize = new Size(140, 5);
  w.addSpacer(4);
  const pct = w.addText(`${done} of ${total} chapters · ${Math.round((done / total) * 100)}%`);
  pct.font = Font.mediumSystemFont(10);
  pct.textColor = ink;
  pct.textOpacity = 0.6;

  Script.setWidget(w);
  Script.complete();
}

// ------------------------------------------------------------------ reader

async function runReader() {
  const state = await readState();

  // A first run, or a phone that has never signed in: ask now, before the
  // page is up, since an alert can't be shown over it.
  if (!Keychain.contains(KEY_EMAIL) || !Keychain.contains(KEY_PASSWORD)) {
    const token = await getToken(true);
    if (!token) {
      const a = new Alert();
      a.title = "Not signed in";
      a.message = "The reader needs your Wazn account, where your Book of Mormon text is kept.";
      a.addAction("OK");
      await a.presentAlert();
      return;
    }
  }

  let first = null;
  let error = null;
  if (state.place) {
    try {
      first = await chapterData(state.place.b, state.place.c);
      first.v = state.place.v || 1;
    } catch (e) {
      error = "Couldn't open " + state.place.b + " " + state.place.c + " — " + (e.message || "no connection");
    }
  }
  const deck = await deckCards();
  const roots = keptRoots();

  const wv = new WebView();
  const persist = () => writeState(state);
  const js = (code) => wv.evaluateJavaScript(code, false).catch(() => {});

  const sendAdds = () =>
    flushAdds(state)
      .then((res) => {
        persist();
        const sent = res.sent.map((s) => s.surface + "@" + s.b + s.c);
        return js(`addResult(${JSON.stringify({ added: res.added, held: res.held, surfaces: sent })})`);
      })
      .catch(() => {
        persist();
        const sent = (state.addQueue || []).map((s) => s.surface + "@" + s.b + s.c);
        return js(`addResult(${JSON.stringify({ queued: true, surfaces: sent })})`);
      });

  const prefetch = (b, c) => {
    const n = neighbourOf(b, c);
    if (n && !local.fileExists(chapterFile(n.b, n.c))) chapterData(n.b, n.c).catch(() => {});
  };

  wv.shouldAllowRequest = (request) => {
    const url = String((request && request.url) || "");
    if (!url.startsWith("wazn://")) return true;
    const q = (k) => {
      const m = url.match(new RegExp(`[?&]${k}=([^&]*)`));
      return m ? decodeURIComponent(m[1]) : "";
    };

    if (url.startsWith("wazn://go")) {
      const b = q("b");
      const c = Number(q("c"));
      const v = Number(q("v")) || 1;
      chapterData(b, c)
        .then((d) => {
          state.place = { b, c, v };
          persist();
          js(`showChapter(${scriptJSON(Object.assign(d, { v }))})`);
          prefetch(b, c);
          if (Date.now() - (d.at || 0) > TAGS_STALE_MS) {
            chapterData(b, c, { refresh: true }).then((f) => js(`updateTags(${JSON.stringify(b)}, ${c}, ${scriptJSON(f.tags)})`)).catch(() => {});
          }
        })
        .catch((e) => js(`showError(${JSON.stringify("Couldn't open " + b + " " + c + " — " + (e.message || "no connection"))})`));
      return false;
    }
    if (url.startsWith("wazn://pos")) {
      state.place = { b: q("b"), c: Number(q("c")), v: Number(q("v")) || 1 };
      persist();
      return false;
    }
    if (url.startsWith("wazn://read")) {
      const key = `${q("b")} ${q("c")}`;
      if (!state.read[key]) {
        state.read[key] = Date.now();
        const day = isoDay();
        state.xpPending[day] = (Number(state.xpPending[day]) || 0) + XP_PER_CHAPTER;
        persist();
        flushXp(state).then(persist);
      }
      return false;
    }
    if (url.startsWith("wazn://settings")) {
      try { state.settings = JSON.parse(q("json")); persist(); } catch (e) { /* keep the old ones */ }
      return false;
    }
    if (url.startsWith("wazn://saved")) {
      try { state.saved = JSON.parse(q("json")); persist(); } catch (e) { /* keep the old list */ }
      return false;
    }
    if (url.startsWith("wazn://add")) {
      try {
        const list = JSON.parse(q("json"));
        const have = new Set(state.addQueue.map((w) => w.surface + "@" + w.b + w.c));
        for (const w of list) if (!have.has(w.surface + "@" + w.b + w.c)) state.addQueue.push(w);
        persist();
        sendAdds();
      } catch (e) { /* nothing queued */ }
      return false;
    }
    if (url.startsWith("wazn://speak")) {
      try { Speech.speak(q("text")); } catch (e) { /* no speech */ }
      return false;
    }
    if (url.startsWith("wazn://download")) {
      downloadAll((d, t) => js(`dlProgress(${Math.round(d)}, ${t})`))
        .then(() => js(`dlProgress(1, 1, "Whole book downloaded ✓")`))
        .catch(() => js(`dlProgress(1, 1, "Download failed — try again with a signal")`));
      return false;
    }
    return false;
  };

  await wv.loadHTML(buildHTML({
    chapter: first,
    place: state.place,
    settings: state.settings,
    read: state.read,
    saved: state.saved,
    deck: deck.cards,
    roots: roots.rows,
    deckTitle: DECK_TITLE,
    xpPerChapter: XP_PER_CHAPTER,
    firstSwipeHint: !state.hinted,
    error,
  }));
  if (first && !state.hinted) { state.hinted = true; persist(); }

  // In the background while reading: fresher deck, roots and tags; the next
  // chapter; anything left over from last time (XP, words saved offline).
  (async () => {
    try {
      if (!deck.fresh) { const cards = await refreshDeck(); await js(`setDeckCards(${scriptJSON(cards)})`); }
    } catch (e) { /* the kept deck will do */ }
    try {
      if (Date.now() - roots.at > ROOTS_STALE_MS || !roots.rows.length) { const rows = await refreshRoots(); await js(`setRoots(${scriptJSON(rows)})`); }
    } catch (e) { /* the kept roots will do */ }
    if (first) {
      prefetch(first.b, first.c);
      if (Date.now() - (first.at || 0) > TAGS_STALE_MS) {
        try {
          const f = await chapterData(first.b, first.c, { refresh: true });
          await js(`updateTags(${JSON.stringify(f.b)}, ${f.c}, ${scriptJSON(f.tags)})`);
        } catch (e) { /* keep the old tags */ }
      }
    }
    if (state.addQueue.length) sendAdds();
    await flushXp(state);
    persist();
  })();

  await wv.present(true);

  // The page is still alive after the sheet closes: take its last word on
  // where you were, then finish anything still pending.
  try {
    const snap = JSON.parse(await wv.evaluateJavaScript("JSON.stringify(snapshot())", false));
    if (snap.place) state.place = snap.place;
    if (snap.settings) state.settings = snap.settings;
    if (Array.isArray(snap.saved)) state.saved = snap.saved;
  } catch (e) { /* the pings already saved it */ }
  writeState(state);
  await flushXp(state);
  writeState(state);
}

if (config.runsInWidget) {
  await runWidget();
} else {
  await runReader();
  Script.complete();
}
