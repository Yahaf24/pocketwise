-- Savings added toward the goal (docs/DECISIONS.md, D7). Saved so far = goals.initial_saved_agorot + these amounts.
-- The id is made in the browser when the form opens, so a double click is recorded once. It is unique per user only.
create table contributions (
  user_id       uuid not null references goals (user_id) on delete cascade,
  id            uuid not null,
  amount_agorot bigint not null check (amount_agorot between 1 and 1000000000),
  saved_on      date not null,
  created_at    timestamptz not null default now(),
  primary key (user_id, id)
);
