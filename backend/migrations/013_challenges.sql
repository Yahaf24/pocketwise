-- Saving challenges (docs/DECISIONS.md, D25). Badges are not stored apart: they follow completed_on.
create table challenges (
  user_id      uuid not null references users (id) on delete cascade,
  id           uuid not null,
  type         text not null check (type in ('save', 'flex', 'count', 'streak', 'check')),
  period       text not null check (period in ('week', 'month')),
  name         text check (char_length(name) between 1 and 60),
  target       bigint not null check (target between 1 and 1000000000), -- agorot for save/flex, otherwise a count
  start_on     date not null,
  completed_on date,
  checkins     date[] not null default '{}',
  created_at   timestamptz not null default now(),
  primary key (user_id, id)
);
