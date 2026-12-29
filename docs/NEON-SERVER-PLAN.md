# Plan: accounts with Flask + Neon

Replaces Supabase (D12) with our own Flask server and the Neon project `pocket-wise`.
Approved by Rahaf on 27 Dec 2026. Dania and Nahla should confirm too, because it changes D12.

**Status:** steps 2–4 are built and tested on a local database. Still to do: the Neon branch (step 1), removing Supabase (step 5), going live (step 6).

## Goal
A user signs up, logs in on any device and finds their income, expenses and goal. Guest mode keeps working without an account.

## How it fits together
```
Browser (Hebrew pages, JS)  --HTTPS, same address-->  Flask on Railway  -->  Neon Postgres
   guest mode: localStorage                           holds the database password
```
- Flask serves both `frontend/` and `/api/...` from **one address**. The login cookie then works in every browser, with no cross-site setup.
- GitHub Pages stays online as the **guest-only** version. Its account pages say accounts are on the other address.
- Calculations stay in the browser (D8). The server only checks and stores data.

## What we keep, change and remove
| | Files |
|---|---|
| Keep | `frontend/auth/*.html`, `app.css`, `auth-validation.js` (form checks), the guest store, the engine |
| Change | `auth.js` and the account store in `storage.js` (call our API instead of Supabase), small parts of `auth-pages.js`, their tests |
| Add | `backend/app/` (server), `backend/migrations/001_accounts.sql`, `tests/test_api.py`, a GitHub workflow that runs the tests |
| Remove, last | `supabase/`, `supabase-config.js`, `tests/test_supabase_auth.py` |

## Tables
Nahla's 11 tables in the Neon `dev` branch are **not touched**. We work in a new Neon branch, `accounts`, created from the empty `main`.

| Table | Columns |
|---|---|
| `users` | id, username (unique, ignoring case), email (unique, ignoring case), password_hash, currency (`ILS`/`USD`, display only), created_at |
| `sessions` | token_hash, user_id, expires_at |
| `login_attempts` | key_hash (hash of email + network address), attempted_at |
| `budgets` | user_id, monthly_income_agorot |
| `expenses` | id, user_id, name, amount_agorot, kind (`essential`/`flexible`) |
| `contributions` | user_id, id (from the browser), amount_agorot, saved_on; added by `002_contributions.sql` |
| `plans` | user_id (one confirmed plan per user), monthly_agorot, start_on; added by `003_plans.sql` |
| `rejections` | user_id, kind (`alt_a`/`alt_b`/`alt_c`), fingerprint; added by `003_plans.sql` |
| `goals` | user_id (so one goal per user), name, target_agorot, initial_saved_agorot, deadline |

Why not use Nahla's tables as they are:
- They have no username and no essential/flexible kind, which alternative C needs.
- They allow several goals (V1 allows one).
- Challenges, push tokens and dated transactions are outside V1.

From Nahla's design we keep the idea of a UUID user id, whole-number amounts, and deleting a user's data together with the user. If the team wants transactions or categories later, they can be added in a new migration.

## API
| Method | Path | What it does |
|---|---|---|
| POST | `/api/signup` | Create an account and log in |
| POST | `/api/login`, `/api/logout` | Start or end a session |
| GET | `/api/me` | Who is logged in |
| DELETE | `/api/me` | Delete the account and all its data (asks for the password) |
| POST | `/api/password` | Change the password (asks for the current one) and log out other browsers |
| GET, PUT | `/api/income` | Monthly income |
| GET, POST | `/api/expenses` | List or add expenses |
| PUT, DELETE | `/api/expenses/<id>` | Change or remove an expense |
| GET, PUT | `/api/goal` | The savings goal |
| GET, POST | `/api/contributions` | List or add savings; the same id twice counts once (D7) |
| DELETE | `/api/contributions/<id>` | Remove a saving |
| GET, PUT, DELETE | `/api/plan` | The confirmed plan (D6). PUT also saves its goal amount, deadline and reduced flexible expenses: everything or nothing |
| GET | `/api/rejections` | Rejected suggestions (D5) |
| PUT | `/api/rejections/<kind>` | Remember a rejection |
| POST | `/api/import` | Copy a guest budget into an empty account: everything or nothing |

## Security
- Passwords are stored only as a scrypt hash (`werkzeug.security`, comes with Flask). Never logged.
- The session cookie is random, `HttpOnly`, `Secure`, `SameSite=Lax`, valid 30 days. The database keeps only its hash, and logout deletes it.
- Every query is filtered by the logged-in user's id, taken from the session and never from the request.
- Requests that change data must be JSON and come from our own address (protects against other sites acting for the user).
- After 5 failed logins for the same email and network within 15 minutes, the user has to wait.
- A failed login never says whether the email exists. Sign-up does have to say when an email or username is taken, because we can't send emails yet.
- The database link lives only in `.env` (local) and in Railway's variables. A test fails if a database link or password appears in the repo.

## What we lose compared with Supabase
Supabase sent emails for us. Until we add an email service:
- **No password reset.** The "forgot password" page will say it isn't available yet. A user who forgets the password can't get back in.
- **No email confirmation.** Someone can sign up with an address that isn't theirs.

This is acceptable for a course demo, not for real users. Email is step 7.

## Steps
Each step ends with passing tests. Steps 1–5 go into one PR to `dev`.

1. **Database:** migration file; create the Neon branch `accounts`; run it there.
2. **Server:** sign-up, login, logout, session, attempt limit. Tests first, including wrong password and expired session.
3. **Data:** income, expenses, goal, delete account. Tests that user A can't read, change or delete user B's data.
4. **Pages:** connect the Hebrew pages; guest mode when there is no server.
5. **Browser check:** full round on this computer: sign up, reload, log out, log in, guest mode. Then remove Supabase and update CLAUDE.md, `DECISIONS.md` and the README.
6. **Go live:** run the migration on Neon `main`, give the server its own limited database user, deploy to Railway, test the live address.
   - **Start settings:** the `Dockerfile`, which Railway detects by itself. GitHub's tests build and start it on every pull request. (`railway.json` is not used: Railway stops reading it on 1 Jan 2027.)
   - **Variables on Railway:** `DATABASE_URL` (secret) and `TRUST_PROXY=1`. Railway sets `PORT` itself.
   - **Tables:** created in Neon `main` on 27 Dec 2026 and identical to the tested ones. Later changes: Railway's **Pre-deploy Command** (service → Settings → Deploy) is `python -m app.migrate`. It runs before each release starts; if it fails, nothing is changed and the release stops. It is a setting and not a file, because of `railway.json`'s end date above.
   - **Rules for a new migration:** it reaches the live database without anyone looking, while the old version still runs. So it only adds things and never deletes or renames (a test checks this). Anything else is agreed with the team and run by hand.
   - **If the server later gets a limited database user,** the pre-deploy command will need its own address with permission to create tables.
7. **Later, separate PRs:** email (password reset, confirmation). Copying guest data, changing the password and the privacy page were built on 27 Dec 2026.

Tests use a real Postgres that runs only on the computer running them (package `pgserver`), here and in GitHub Actions. They can't be pointed at Neon, because they empty the tables.

## Needed from the team
| When | Who | What |
|---|---|---|
| Before step 1 | Rahaf | Reconnect the Neon connector with Rahaf's own account |
| Step 2 | Rahaf | Paste the `accounts` branch link into `.env` |
| Before step 5 | Nahla, Dania | Confirm Flask + Neon instead of Supabase |
| Before step 6 | Rahaf | Reset the `neondb_owner` password; check what Railway costs on the current plan |
| Any time | Nahla | Share server code if there is any, so we can reuse it |
