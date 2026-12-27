-- PocketWise accounts: Flask server + Neon Postgres (docs/NEON-SERVER-PLAN.md).
-- Run with: python -m app.migrate   (from backend/)
--
--   * Money is integer agorot (bigint), never floats (CLAUDE.md rule 2). Max ₪10,000,000 = 1,000,000,000 agorot (D2).
--   * One savings goal per user (rule 6): goals.user_id is the primary key.
--   * Deleting a user deletes all their data (on delete cascade).
-- Only the server connects to this database, and it filters every query by the logged-in user.

create table users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null check (char_length(username) between 3 and 30),
  email         text not null check (char_length(email) <= 254),
  password_hash text not null,
  currency      text not null default 'ILS' check (currency in ('ILS', 'USD')),  -- display symbol only (D9)
  created_at    timestamptz not null default now()
);
create unique index users_username_unique on users (lower(username));
create unique index users_email_unique on users (lower(email));

-- The browser holds a random token in a cookie; only its hash is kept here.
create table sessions (
  token_hash text primary key,
  user_id    uuid not null references users (id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_user_id_idx on sessions (user_id);

-- Failed logins. key_hash = hash of email + network address, so neither is stored.
create table login_attempts (
  key_hash     text not null,
  attempted_at timestamptz not null default now()
);
create index login_attempts_key_idx on login_attempts (key_hash, attempted_at);

create table budgets (
  user_id               uuid primary key references users (id) on delete cascade,
  monthly_income_agorot bigint not null check (monthly_income_agorot between 0 and 1000000000)
);

create table expenses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  amount_agorot bigint not null check (amount_agorot between 0 and 1000000000),
  kind          text not null check (kind in ('essential', 'flexible')),
  created_at    timestamptz not null default now()
);
create index expenses_user_id_idx on expenses (user_id);

create table goals (
  user_id              uuid primary key references users (id) on delete cascade,
  name                 text not null check (char_length(name) between 1 and 60),
  target_agorot        bigint not null check (target_agorot between 1 and 1000000000),
  initial_saved_agorot bigint not null default 0 check (initial_saved_agorot between 0 and 1000000000),
  deadline             date not null
);
