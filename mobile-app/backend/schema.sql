CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (user_id, name),
  UNIQUE (id, user_id)
);

CREATE TABLE IF NOT EXISTS recurring_expenses (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  category_id integer,
  day_of_month integer NOT NULL CHECK (day_of_month BETWEEN 1 AND 28),
  active boolean NOT NULL DEFAULT true,
  last_applied_month text,
  FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('expense','income')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  category_id integer,
  occurred_on date NOT NULL,
  note text,
  recurring_id integer REFERENCES recurring_expenses(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id)
);
CREATE INDEX IF NOT EXISTS transactions_user_date ON transactions(user_id, occurred_on DESC);

CREATE TABLE IF NOT EXISTS budgets (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id integer NOT NULL,
  limit_cents integer NOT NULL CHECK (limit_cents >= 0),
  PRIMARY KEY (user_id, category_id),
  FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS goals (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_cents integer NOT NULL CHECK (target_cents > 0),
  saved_cents integer NOT NULL DEFAULT 0 CHECK (saved_cents >= 0),
  target_date date
);

CREATE TABLE IF NOT EXISTS settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
  monthly_budget_cents integer CHECK (monthly_budget_cents >= 0),
  notify_budget boolean NOT NULL DEFAULT true,
  notify_daily boolean NOT NULL DEFAULT false,
  notify_recurring boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS push_tokens (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL,
  PRIMARY KEY (user_id, token)
);

-- Monthly savings goal, and a log of changes to goal balances ("saved this month").
ALTER TABLE settings ADD COLUMN IF NOT EXISTS monthly_savings_cents integer CHECK (monthly_savings_cents >= 0);
CREATE UNIQUE INDEX IF NOT EXISTS goals_id_user ON goals(id, user_id);
CREATE TABLE IF NOT EXISTS savings_deposits (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id integer NOT NULL,
  amount_cents integer NOT NULL,
  month text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (goal_id, user_id) REFERENCES goals(id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS savings_deposits_user_month ON savings_deposits(user_id, month);

-- Which in-app alerts the user wants.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS notify_savings boolean NOT NULL DEFAULT true;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS notify_spending boolean NOT NULL DEFAULT true;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS notify_inactive boolean NOT NULL DEFAULT true;

-- Weekly challenges: daily "no food delivery" check-ins, and challenges already completed.
CREATE TABLE IF NOT EXISTS challenge_checkins (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE TABLE IF NOT EXISTS challenge_awards (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge text NOT NULL,
  week date NOT NULL,
  PRIMARY KEY (user_id, challenge, week)
);
