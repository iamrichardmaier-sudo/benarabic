-- Words saved while reading, put into one of the reader's own decks in a
-- single call.
--
-- The Scriptable Book of Mormon reader collects words as they are tapped and
-- sends them in one go — at the end of a chapter, or later from a queue kept
-- while offline. Doing that over REST would be five round trips a word (key,
-- word, deck membership, Learn membership, card), each of which can fail
-- halfway; here it is one call that either lands or doesn't.
--
-- SECURITY INVOKER: row-level security applies exactly as it does to the web
-- app. The deck is the caller's own, so only they can fill it, and the cards
-- are written under auth.uid().
--
-- Each word is:
--   1. found in the shared word bank by its folded key, or added to it
--      (an existing entry is never overwritten — the same rule as ensureWord);
--   2. put in the deck named p_deck_title, created on first use and taken up
--      into the reader's Learn section;
--   3. given a flashcard, unless the reader already holds one for that word —
--      by word_id, or by the word itself for a card typed in by hand.
--
-- Returns one row per input word: its key and whether a card was added
-- ('added') or one was already held ('held').
create or replace function public.save_reader_words(p_deck_title text, p_words jsonb)
returns table (key text, status text)
language plpgsql
security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  deck uuid;
  w jsonb;
  k text;
  wid uuid;
  shown text;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select d.id into deck
    from decks d
   where d.created_by = uid and d.title = p_deck_title
   order by d.created_at
   limit 1;
  if deck is null then
    insert into decks (title, icon, is_public, status, created_by)
    values (p_deck_title, 'book', false, 'draft', uid)
    returning id into deck;
  end if;

  insert into user_decks (user_id, deck_id) values (uid, deck)
  on conflict (user_id, deck_id) do nothing;

  for w in select * from jsonb_array_elements(coalesce(p_words, '[]'::jsonb)) loop
    shown := nullif(trim(w->>'word'), '');
    continue when shown is null;
    k := normalize_arabic(shown);

    select x.id into wid from words x where x.key = k;
    if wid is null then
      insert into words (key, word, word_voweled, english, root, word_type, verb_form, created_by)
      values (k, shown, coalesce(nullif(w->>'word_voweled', ''), shown),
              nullif(w->>'english', ''), nullif(w->>'root', ''),
              nullif(w->>'word_type', ''), nullif(w->>'verb_form', ''), uid)
      on conflict on constraint words_key_key do nothing
      returning id into wid;
      if wid is null then
        select x.id into wid from words x where x.key = k;
      end if;
    end if;

    insert into deck_words (deck_id, word_id) values (deck, wid)
    on conflict (deck_id, word_id) do nothing;

    if exists (
      select 1 from flashcards f
       where f.user_id = uid
         and (f.word_id = wid or normalize_arabic(split_part(f.word, '/', 1)) = k)
    ) then
      key := k; status := 'held';
    else
      insert into flashcards (
        user_id, word_id, word, word_voweled, english, root, word_type, verb_form,
        past_tense, present_tense, masdar_form, gender, fusha_plural, shaami, shaami_plural,
        companion_forms, quran_example, quran_example_en, quran_reference,
        learning_stage, next_review_date, interval_days, ease_factor,
        intensive_day, intensive_reps_done, next_review_at, tagged_at
      )
      select uid, x.id, x.word, coalesce(x.word_voweled, x.word), x.english, x.root, x.word_type, x.verb_form,
             x.past_tense, x.present_tense, x.masdar_form, x.gender, x.fusha_plural, x.shaami, x.shaami_plural,
             x.companion_forms, x.quran_example, x.quran_example_en, x.quran_reference,
             'new', current_date, 1, 2.5,
             null, 0, null, case when x.root is not null then now() end
        from words x where x.id = wid;
      key := k; status := 'added';
    end if;
    return next;
  end loop;
end;
$$;

grant execute on function public.save_reader_words(text, jsonb) to authenticated;
