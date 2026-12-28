-- Expense categories and a planned monthly budget for each one (docs/DECISIONS.md, D19).
-- The number 004 is skipped: a removed feature already used it in the team's database.
alter table expenses add column category text not null default 'other'
  check (category in ('food', 'transport', 'clothes', 'fun', 'subscriptions', 'other'));

create table category_budgets (
  user_id       uuid not null references users (id) on delete cascade,
  category      text not null check (category in ('food', 'transport', 'clothes', 'fun', 'subscriptions', 'other')),
  amount_agorot bigint not null check (amount_agorot between 1 and 1000000000),
  primary key (user_id, category)
);
