-- "Forgot my password" (docs/DECISIONS.md, D27). Only the hash of the emailed token is kept, and it works once.
create table password_resets (
  token_hash text primary key,
  user_id    uuid not null references users (id) on delete cascade,
  expires_at timestamptz not null
);
create index password_resets_user_id_idx on password_resets (user_id);
