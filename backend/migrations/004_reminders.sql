-- Gentle reminders (docs/DECISIONS.md, D15): one row per device that turned notifications on.
-- The only activity kept is when that device last opened the app.
create table push_subscriptions (
  endpoint     text primary key check (char_length(endpoint) <= 1000),
  user_id      uuid not null references users (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  lang         text not null check (lang in ('he', 'ar', 'en')),
  last_seen_at timestamptz not null default now(),
  last_sent_at timestamptz,
  sent_count   int not null default 0
);
create index push_subscriptions_user_idx on push_subscriptions (user_id);
