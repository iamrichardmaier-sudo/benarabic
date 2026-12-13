import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { VERB_FORM_GLOSSES } from './morphology';
import { BOM_BOOKS } from './bom-books';

// The Scriptable Book of Mormon reader (scripts/scriptable/wazn-bom.js) is
// one file that nothing else compiles. Its page-building half is pure, so it
// is built here and its page script parsed — a stray quote fails here rather
// than on the phone.
const src = readFileSync('scripts/scriptable/wazn-bom.js', 'utf8');
const start = src.indexOf('// ---- page (begin)');
const end = src.indexOf('// ---- page (end)');
const page = new Function(
  `${src.slice(start, end)}\nreturn { BOOKS, FORMS, buildHTML, tokens, lookupKey, chapterSurfaces, scriptJSON };`,
)() as {
  BOOKS: [string, string, string, number][];
  FORMS: Record<string, [string, string, string]>;
  buildHTML: (boot: Record<string, unknown>) => string;
  tokens: (t: string) => { t: string; w: boolean; k?: string }[];
  lookupKey: (w: string) => string;
  chapterSurfaces: (v: { a: string }[]) => string[];
  scriptJSON: (v: unknown) => string;
};

const pageScript = (html: string) => html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

describe('the Scriptable Book of Mormon reader', () => {
  it('builds a page whose script parses, with a chapter and without one', () => {
    const chapter = {
      b: 'Alma', c: 5, v: 3,
      verses: [{ v: 1, a: 'وَحَدَثَ أَنَ أَلْما بَدَأَ—يُلْقي "كَلِمَةَ" اللّهِ، </script>', e: 'Now it came to pass' }],
      tags: { 'أَلْما': [null, 'أَلْما', 'proper_noun', null, 'Alma'] },
    };
    for (const boot of [{ chapter }, { chapter: null, error: 'offline' }]) {
      const html = page.buildHTML({ place: null, settings: {}, read: {}, saved: [], deck: [], roots: [], deckTitle: 'Book of Mormon', xpPerChapter: 10, ...boot });
      expect(() => new Function(pageScript(html))).not.toThrow();
      // Text from the chapter can never close the script element early.
      expect(pageScript(html)).not.toContain('</script>');
    }
  });

  it('lists the same books and chapter counts as the app', () => {
    expect(page.BOOKS.map(([code, , , n]) => [code, n])).toEqual(BOM_BOOKS.map((b) => [b.code, b.chapters]));
  });

  it('explains the verb forms exactly as the app does', () => {
    for (const [form, gloss] of Object.entries(VERB_FORM_GLOSSES)) {
      expect(page.FORMS[form]).toEqual([gloss.pattern, gloss.summary, gloss.detail]);
    }
    expect(Object.keys(page.FORMS)).toEqual(Object.keys(VERB_FORM_GLOSSES));
  });

  it('splits words glued by a dash, and looks them up without their punctuation', () => {
    const words = page.tokens('بَدَأَ—يُلْقي كَلِمَةَ، اللّهِ.').filter((t) => t.w).map((t) => t.k);
    expect(words).toEqual(['بَدَأَ', 'يُلْقي', 'كَلِمَةَ', 'اللّهِ']);
  });

  it('asks for a word with and without a joined wa/fa', () => {
    const s = page.chapterSurfaces([{ a: 'وَكِتابٌ فَقالَ' }]);
    expect(s).toEqual(expect.arrayContaining(['وَكِتابٌ', 'كِتابٌ', 'فَقالَ', 'قالَ']));
  });
});
