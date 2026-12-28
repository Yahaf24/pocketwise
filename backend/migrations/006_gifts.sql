-- One-time presents the user bought after reaching a goal (docs/DECISIONS.md, D20).
-- Not in `expenses`, because those repeat every month.
create table gifts (
  user_id       uuid not null references users (id) on delete cascade,
  id            uuid not null,
  name          text not null check (char_length(name) between 1 and 60),
  amount_agorot bigint not null check (amount_agorot between 1 and 1000000000),
  paid_on       date not null,
  created_at    timestamptz not null default now(),
  primary key (user_id, id)
);
