-- The dated one-time expenses (docs/DECISIONS.md, D21) use the table of bought presents (006), which gets a
-- category and essential/flexible. Columns are only added: the rows already there are presents, and stay so.
alter table gifts
  add column category text not null default 'presents' check (category ~ '^[a-z0-9_-]{1,40}$'),
  add column kind text not null default 'flexible' check (kind in ('essential', 'flexible'));
