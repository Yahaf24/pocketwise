-- PocketWise accounts (D12): profiles, income, expenses and the savings goal, one set per user.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
--
-- Rules kept from the engine:
--   * Money is integer agorot (bigint), never floats (CLAUDE.md rule 2). Max ₪10,000,000 = 1,000,000,000 agorot (D2).
--   * One active savings goal per user (rule 6): goals.user_id is unique.
--   * Expenses are "essential" or "flexible" (D4).
-- Security:
--   * Row Level Security is on for every table. A signed-in user can read and change only rows whose
--     user_id (or profiles.id) equals auth.uid(). Anonymous visitors get nothing.
--   * The profile row is created by a trigger when Supabase Auth creates the user, so the browser
--     never needs permission to insert profiles for other ids.

-- ---------- profiles ----------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null,
  currency   text not null default 'ILS' check (currency in ('ILS', 'USD')),  -- display symbol only (D9)
  created_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[A-Za-z0-9_.א-ת-]{3,30}$')
);
create unique index profiles_username_unique on public.profiles (lower(username));

-- ---------- budgets (monthly income) ----------
create table public.budgets (
  user_id               uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  monthly_income_agorot bigint not null default 0 check (monthly_income_agorot between 0 and 1000000000),
  updated_at            timestamptz not null default now()
);

-- ---------- expenses ----------
create table public.expenses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name          text not null check (char_length(name) between 1 and 60),
  amount_agorot bigint not null check (amount_agorot between 0 and 1000000000),
  kind          text not null check (kind in ('essential', 'flexible')),
  created_at    timestamptz not null default now()
);
create index expenses_user_id_idx on public.expenses (user_id);

-- ---------- goals (one active goal per user) ----------
create table public.goals (
  user_id              uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  name                 text not null check (char_length(name) between 1 and 60),
  target_agorot        bigint not null check (target_agorot between 1 and 1000000000),
  initial_saved_agorot bigint not null default 0 check (initial_saved_agorot between 0 and 1000000000),
  deadline             date not null,
  updated_at           timestamptz not null default now()
);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.budgets  enable row level security;
alter table public.expenses enable row level security;
alter table public.goals    enable row level security;

-- profiles: read and update your own row. Insert happens only through the trigger below; delete through
-- deleting the auth user (cascade).
create policy "profiles: read own"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "budgets: read own"   on public.budgets for select to authenticated using ((select auth.uid()) = user_id);
create policy "budgets: insert own" on public.budgets for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "budgets: update own" on public.budgets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "budgets: delete own" on public.budgets for delete to authenticated using ((select auth.uid()) = user_id);

create policy "expenses: read own"   on public.expenses for select to authenticated using ((select auth.uid()) = user_id);
create policy "expenses: insert own" on public.expenses for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "expenses: update own" on public.expenses for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "expenses: delete own" on public.expenses for delete to authenticated using ((select auth.uid()) = user_id);

create policy "goals: read own"   on public.goals for select to authenticated using ((select auth.uid()) = user_id);
create policy "goals: insert own" on public.goals for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "goals: update own" on public.goals for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "goals: delete own" on public.goals for delete to authenticated using ((select auth.uid()) = user_id);

-- Visitors who are not signed in get no access at all (RLS already blocks them; this removes the grants too).
revoke all on public.profiles, public.budgets, public.expenses, public.goals from anon;
-- Signed-in users need table access for the policies above to apply (new Supabase projects may not grant
-- it automatically). RLS still limits every row to its owner.
grant select, insert, update, delete on public.budgets, public.expenses, public.goals to authenticated;
grant select on public.profiles to authenticated;
-- Users may change only their username and currency, never their id.
revoke update on public.profiles from authenticated;
grant update (username, currency) on public.profiles to authenticated;

-- ---------- create the profile when a user signs up ----------
-- security definer so it can insert into profiles; empty search_path so it can't be tricked into other schemas.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
