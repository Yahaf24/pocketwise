-- The confirmed plan (docs/DECISIONS.md, D6): save this much every month, counted from start_on, toward the goal.
-- It changes only when the user confirms another plan or removes it.
create table plans (
  user_id        uuid primary key references goals (user_id) on delete cascade,
  monthly_agorot bigint not null check (monthly_agorot between 1 and 1000000000),
  start_on       date not null
);

-- Suggestions the user said no to (D5): hidden while the financial assumptions have the same fingerprint.
create table rejections (
  user_id     uuid not null references goals (user_id) on delete cascade,
  kind        text not null check (kind in ('alt_a', 'alt_b', 'alt_c')),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{16}$'),
  primary key (user_id, kind)
);
