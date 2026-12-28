-- Signing a TV in from a phone.
--
-- The TV asks for a short code and shows it. The learner, already signed in on
-- their phone, types the code at /tv/link, and the tv-pair edge function makes
-- a one-time sign-in token for their account and leaves it on the row. The TV,
-- polling with the secret only it was given, collects the token and signs in
-- with it: a session of its own, so the phone's session is untouched.
--
-- Only the edge function (service role) touches this table: RLS is on with no
-- policies, so the anon and authenticated keys can neither read nor write it.
create table if not exists public.tv_pairings (
  code text primary key,
  secret_hash text not null,
  user_id uuid references auth.users (id) on delete cascade,
  token_hash text,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);

alter table public.tv_pairings enable row level security;

create index if not exists tv_pairings_created_at_idx on public.tv_pairings (created_at);
