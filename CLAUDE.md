# PocketWise — Project Memory for Claude Code

PocketWise is a student budgeting and savings-goal planning web app (HUJI course 55312, team: Rahaf, Dania, Nahla).
It answers three questions: How much do I have each month? Can I reach my savings goal by my deadline? If not, what are realistic alternatives?

The full specification lives in the claude.ai Project "data science" (project description). This file is the short, always-loaded version.
Calculation rules and settled decisions: `docs/DECISIONS.md` — read it before touching anything in `backend/pocketwise_engine/`.

## Stack (V1)
- Frontend: plain HTML + CSS + JavaScript (no framework), responsive, accessible forms. UI in Hebrew, RTL (D10). Calculations run in a JS mirror of the engine, checked against `tests/vectors.json` (D8): `frontend/js/engine.js`. Change both engines together.
- Backend: Python 3.11+, Flask server in `backend/app/` for optional accounts (D13). It only checks and stores data.
- Calculation engine: `backend/pocketwise_engine/` — pure Python, no Flask, no I/O. **Built and tested.**
- Storage: guest mode = browser LocalStorage (no account needed, always kept). Optional accounts (D13): the Flask server + Neon Postgres. The database address lives only in `.env` and the host's settings, never in `frontend/` or git. Supabase (D12) is no longer used by the pages; `supabase/` stays until Dania and Nahla confirm D13.

## Commands
```bash
pip install -r requirements-dev.txt
python -m pytest -q          # run all tests (must pass before any commit); also runs the JS tests if Node is installed
node --test "tests/js/*.test.js"  # JS tests only (accounts, storage)
python -m app                # from backend/: run the site + server on http://localhost:8000 (local database in .localdb/)
python -m app.migrate        # from backend/: create/update tables in DATABASE_URL
```

## Layout
```
backend/pocketwise_engine/   calculation engine: engine.py (assess, alternatives, contributions),
                             months.py (planning_months, add_months), validation.py (parse_amount → agorot, parse_goal, ...),
                             display.py (format_money: ₪/$ symbol, display only)
frontend/index.html          the app: home, budget, goal and settings screens in one page (#home, #budget, #goal, #settings;
                             js/plan.js, css/plan.css). plan.html only sends old links here; icons and logo in img/
frontend/js/engine.js        browser copy of the engine (D8): assess, planningMonths, parseAmount, formatMoney, goalLight
frontend/js/money-rain.js    decorative "money rain" when the goal becomes Already Achieved (shouldCelebrate, moneyRain)
frontend/js/goal-light.js    goal light from goal_light(status) + celebration on reaching the goal (D11)
frontend/js/party-lights.js  decorative twinkling string lights for the celebration
frontend/css/goal-light.css  styles for the goal light and the celebration banner
frontend/js/motion-settings.js  one "celebration animations" on/off for all effects, saved in localStorage
                             (celebrationsEnabled, setCelebrationsEnabled; effects check celebrationMotionAllowed())
frontend/privacy.html        what is stored and where (Hebrew); keep it true when storage or hosting changes
frontend/js/i18n.js, ar.js, en.js   Hebrew / Arabic / English (D14): wrap new UI text in t() and add it to ar.js and en.js
frontend/demo/               standalone demo pages (serve with: python -m http.server 8000 --directory frontend)
Dockerfile                   how the host (Railway) installs and starts the server; built and started by GitHub's tests
backend/app/                 Flask server: accounts.py (sign-up, login, sessions, change password, delete account),
                             budget.py (income, expenses, goal, savings, confirmed plan, rejections, copying a guest budget), migrate.py, __main__.py (run locally); tables in backend/migrations/
frontend/auth/               account pages: signup, login, forgot-password (not available yet), account (Hebrew RTL)
frontend/js/auth.js          talks to the server (createApi, createAuth, getSession: one request per page; auth null = no server, guest only);
                             auth-validation.js = form checks + Hebrew errors; auth-pages.js = page logic
frontend/js/storage.js       guest store (localStorage) and account store (our server); same methods, integer agorot
frontend/css/app.css         shared indigo colours (light and dark) and basic shapes; green = on track, amber = flexible expense
supabase/                    old Supabase schema (D12), unused; remove after D13 is confirmed
tests/                       pytest tests; tests/vectors.json = shared test cases (also for future JS mirror); tests/js = Node tests
docs/DECISIONS.md            calculation rules + open decisions
design/                      Stitch export review and design notes
.claude/                     Claude Code agents, skills, hooks for this repo
claude-setup/                source copy of .claude/; `python setup_claude.py` reinstalls it
```

## Claude Code setup
- Skill `spec-check`: review a screen, Stitch export, UI text or diff against the V1 spec and DECISIONS.md.
- Agent `test-writer`: writes pytest tests for engine rules and (later) Flask endpoints.
- Hook (PostToolUse on Write/Edit): `.claude/hooks/check_python.py` compile-checks Python and re-runs the tests; fix any failure it reports before moving on.
- Stitch MCP server is connected for design work (screens, design system).

## Non-negotiable rules
1. Financial calculations are deterministic Python/JS. NEVER use an LLM to compute or invent amounts.
2. Money is stored as integer agorot (₪1 = 100). Never use floats for money. Convert at the edges only.
3. Never change an essential expense automatically. Alternative C may only touch flexible expenses, and only after the user confirms.
4. Never apply a recommendation or overwrite a confirmed plan without explicit user confirmation.
5. A rejected suggestion is not shown again unless the financial assumptions change (fingerprint) or the user asks to compare again.
6. Several savings goals side by side, by priority; the same money is never counted for two (D23, replaces V1's single goal).
7. One month-counting rule everywhere: `planning_months()` in `months.py`. Never count months another way on any screen.
8. Out of V1 scope — do not build: bank integration, push/email notifications, payments, investment advice, cost splitting with roommates, currency conversion / exchange rates. (Choosing the ₪ or $ display symbol is allowed — display only, see D9. Optional accounts are allowed — D13; guest mode must keep working, and every server query must be limited to the logged-in user.)
9. Tone in all UI text: supportive, nonjudgmental, no financial shaming.
10. Do not invent user research, testimonials, metrics, or claim a feature works unless it is implemented and tested.

## How to work in this repo (Karpathy rules)
- **Think before coding:** state assumptions; if a requirement is ambiguous, list options and ask.
- **Keep it simple:** minimum code for the request. No speculative features or abstractions.
- **Surgical changes:** touch only the files the task needs.
- **Test first:** for engine changes, add/extend a case in `tests/vectors.json` or `tests/test_engine.py` first, watch it fail, then implement.
- Use `/plan` before any change spanning more than one module.

## Status (updated 27 Dec 2026)
- Phase 1 research: done. Phase 2 Stitch design: 4 of 10 screens exported, review in `design/stitch-review.md`.
- Phase 4 engine: implemented with tests (T01–T06, T08, T09 at engine level), plus stage-2 hardening: month edge cases, status order, alternative C boundaries, validation edges, `total_contributed()` (S = initial amount + contributions). Plus `format_money()` (₪/$, D9). 94 tests passing.
- Decided 22 Nov 2026: D8 = calculations in the browser (JS mirror), D2 = hide ".00" on whole amounts, D10 = Hebrew RTL UI. D9 still needs team confirmation.
- 20 Dec 2026: Supabase accounts (D12) built. 27 Dec 2026: replaced by our own Flask server + Neon (D13) on `feature/neon-server`; plan in `docs/NEON-SERVER-PLAN.md`. Dania and Nahla still to confirm D13.
- 27 Dec 2026: JS mirror of the engine and the budget and goal screen built on `feature/budget-screen`, for guests and accounts. Rejecting suggestions (D5) and the confirmed plan (D6) came in upgrade step 3.
- 27 Dec 2026: online at https://pocketwise-production-f91ec0d4.up.railway.app (Railway + Neon `main`). Every merge to `main` updates it. The local `.env` points at the live database: set `DATABASE_URL=` (empty) when running or testing locally.
- 27 Dec 2026: app upgrade, step 1 of 4 (new indigo look, home screen, menu, editing expenses) is live. Step 4 (copy a guest budget into an account, change password, privacy page) is live. The team agreed to D5, D6 and D7. Step 2 savings tracking (D7) is live. Step 3 choosing/rejecting plans (D5, D6) is live (migration 003 is on Neon `main`). New migrations: Railway's Pre-deploy Command `python -m app.migrate` adds them to Neon `main` before each release (Rahaf sets it in Railway's settings; until that is done, run them by hand before merging to `main`). Migrations only add, never delete or rename. The team should confirm how a plan "no longer fits" (D6).
- Next: put the spec into `docs/PRD.md`.
- 5-minute project pitch deck (English, for Ofek): https://claude.ai/artifact/HzYt1GjXKF5KT3Zq4G8JjS
