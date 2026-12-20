# V2 plan: user accounts and a database (Proposed, not built)

Status: **superseded in part (20 Dec 2026).** Accounts were built with **Supabase** instead of Flask + PostgreSQL; see D12 in `DECISIONS.md` and `supabase/README.md`. The security rules and data ideas below still apply.
Until the team agrees (see D12 in `DECISIONS.md`), V1 rules stay in force: no login, LocalStorage only (CLAUDE.md rule 8).

## Why
In V1 a user's data lives only in their own browser. If they clear the browser or switch device, the goal and the history are gone.
V2 adds an account (username + password) so the data is saved on a server and comes back after logging in on any device.

## What stays the same
- **Calculations** still run in the browser (D8) with the same rules (D1–D7). The server stores data; it does not invent or change amounts.
- **Money** is still integer agorot, in the database too (`BIGINT`), never floats.
- **Guest mode** still works without an account (LocalStorage). An account is optional.
- **One active goal** per user (CLAUDE.md rule 6).
- Rules 3–5 (never change essential expenses, never apply a recommendation without confirmation, rejected suggestions) apply unchanged.

## Architecture
```
Browser (HTML/JS, engine mirror)  ──HTTPS/JSON──>  Flask API  ──>  PostgreSQL
        LocalStorage (guest mode)                  (auth, save/load)
```
- **Backend:** Flask (already in the stack). New package `backend/app/`, separate from the pure engine.
- **Database:** PostgreSQL. A hosted free tier (for example Neon) for the live demo, and a local database or SQLite for tests.
- **Hosting:** GitHub Pages can only serve static files, so the Flask API needs its own host. The static site can stay on Pages and call the API, or Flask can serve both. Team to choose (open question 1).

## Accounts and security (minimum)
- Sign-up: username + password. Password at least 8 characters.
- Passwords are stored **only as a hash** (`werkzeug.security.generate_password_hash`, scrypt), never as plain text, never logged.
- Login session: a cookie with `HttpOnly`, `Secure`, `SameSite=Lax`. Log out ends the session.
- Limit repeated login attempts (for example 5 failures, then wait).
- Every query is filtered by the logged-in user's id: a user can only read and change their own data.
- Error messages don't reveal whether a username exists ("username or password is incorrect").
- "Delete my account" removes the user and all their data.
- Secrets (database URL, session secret key) come from environment variables, never committed to git.

## Data model (first draft)
| Table | Main columns |
|---|---|
| `users` | id, username (unique), password_hash, created_at |
| `profiles` | user_id, monthly_income_agorot, currency (`ILS`/`USD`, display only, D9) |
| `expenses` | id, user_id, name, amount_agorot, kind (`essential`/`flexible`) |
| `goals` | id, user_id, target_agorot, initial_saved_agorot, deadline, is_active (max one active per user) |
| `contributions` | id (client-generated, D7), goal_id, amount_agorot, date |
| `plans` | id, goal_id, confirmed_at, chosen_alternative, details |
| `rejections` | id, user_id, suggestion, fingerprint (D5) |
| `settings` | user_id, celebrations_enabled (D11) |

## API (first draft)
| Method | Path | What it does |
|---|---|---|
| POST | `/api/signup` | Create an account |
| POST | `/api/login` / `/api/logout` | Start or end a session |
| GET | `/api/me/data` | Load all of the user's data |
| PUT | `/api/me/data` | Save the user's data (validated with the engine's `validation.py`) |
| DELETE | `/api/me` | Delete the account and all data |

## Moving guest data into an account
When a guest signs up, the app **asks** whether to copy the data saved in this browser into the new account. Nothing is copied without that confirmation (rule 4).

## Out of scope even in V2 (unless the team decides otherwise)
Bank integration, multiple goals, payments, investment advice, push/email notifications.
Note: "forgot my password" by email needs an email service, so it is listed as open question 3.

## Phases
1. Team agrees on D12 → update CLAUDE.md rule 8 and the Stack section.
2. Flask app skeleton + database schema + tests (sign-up, login, wrong password, one user can't read another's data).
3. Save/load endpoints + tests.
4. Frontend: login and sign-up screens (Hebrew RTL, D10), "save to account", import guest data.
5. Deploy the API and database; connect the live site.

## Open questions for the team
1. Hosting: keep the site on GitHub Pages and host only the API elsewhere, or move everything to one host?
2. Username, or email as the login name?
3. Password reset: skip for now, or add an email service?
4. Privacy note: who is responsible for the data, and which contact details to show (needs real details from the team).
5. Is V2 inside the course deadline, or a follow-up after V1 is finished?
