-- Step 12: This or That gets a fresh set of questions every round again.
-- The game looks up and saves each day's questions by round, but this database never got the
-- round_id column, so every lookup failed and the game fell back to the same 10 built-in questions.
-- Safe to run more than once.

alter table public.daily_thisorthat
  add column if not exists round_id uuid references public.rounds(id) on delete cascade;

create unique index if not exists daily_thisorthat_round_id_key
  on public.daily_thisorthat (round_id);
