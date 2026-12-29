-- A user's own categories, and their changes to the built-in ones (docs/DECISIONS.md, D19). Only adds a table.
-- A category is never removed, only hidden, so expenses that use it keep their name, colour and icon.
create table category_settings (
  user_id uuid not null references users (id) on delete cascade,
  id      text not null check (id ~ '^[a-z0-9_-]{1,40}$'),
  name    text check (char_length(name) between 1 and 30),  -- null: the built-in name, in the reader's language
  colour  text not null check (colour ~ '^#[0-9A-Fa-f]{6}$'),
  icon    text not null check (icon ~ '^[a-z]{1,20}$'),
  hidden  boolean not null default false,
  primary key (user_id, id)
);
