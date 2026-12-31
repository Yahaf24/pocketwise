# PocketWise — Calculation Rules & Decisions

Status legend: **Proposed** = implemented as the default, team has not yet confirmed. **Agreed** = team confirmed.
All rules below are implemented in `backend/pocketwise_engine/` and covered by `tests/`.

## Variables
| Symbol | Meaning |
|---|---|
| I | Estimated average monthly income |
| E | Total estimated monthly expenses (essential + flexible) |
| B | Available monthly balance = I − E (may be negative) |
| T | Target amount |
| S | Already saved = amount entered at goal creation + recorded contributions |
| G | Remaining requirement = max(T − S, 0) |
| M | Planning months (see D1) |
| R | Required monthly saving = G / M, rounded **up** to the agora |

## D1 — Month counting (Proposed)
M = number of **whole** calendar months from today until the deadline. Partial months are not counted.
Implementation: the largest n such that "today + n months" ≤ deadline, where adding months clamps to the end of the month (31 Jan + 1 month = 28/29 Feb).

| Today | Deadline | M |
|---|---|---|
| 8 Nov 2026 | 8 May 2027 | 6 |
| 8 Nov 2026 | 20 May 2027 | 6 |
| 8 Nov 2026 | 7 May 2027 | 5 |
| 31 Jan 2027 | 28 Feb 2027 | 1 |

If M < 1 (deadline less than a month away, or passed) → status **Needs Updated Information**.
At goal creation, a deadline that is today or in the past is rejected as invalid input.

## D2 — Money and rounding (Proposed)
- All amounts stored as integer agorot. Inputs accept at most 2 decimal places; negative, non-numeric, NaN/∞ and amounts above ₪10,000,000 are rejected.
- R is rounded **up** to the agora (you cannot save a fraction of an agora; rounding down would leave the goal short).
- Feasibility is decided exactly: **feasible ⇔ B × M ≥ G** (no rounding involved). This is equivalent to B ≥ R.
- Display formatting never feeds back into calculations. Decided 22 Nov 2026: symbol first, thousands separators, and ".00" hidden on whole amounts (`₪800`, `₪800.01`, `₪0.50`). Implemented once in `format_money()` (D9).

## D3 — Statuses (Proposed)
Checked in this order:
1. **Already Achieved** — G = 0.
2. **Needs Updated Information** — M < 1.
3. **Feasible** — B × M ≥ G.
4. **Not Feasible** — otherwise (includes B ≤ 0).

## D4 — Alternatives (Proposed)
Shown only when status is Not Feasible. Order and letters match the spec and tests.

- **A — Extend deadline.** Shortest whole-month plan: M′ = ⌈G / B⌉, new deadline = today + M′ months. Example: ₪6,000 at ₪800/month → 7.5 → **8 months, ₪750/month, ₪50 left**. Not available if B ≤ 0, or if the new date would be after the year 9999.
- **B — Adjust goal amount.** Largest target reachable by the current deadline: T′ = S + B × M. Example: 0 + 800 × 6 = **₪4,800**. Not available if B ≤ 0.
- **C — Adjust flexible expenses.** Needed reduction = R − B (the monthly shortfall). Available only if total flexible expenses ≥ that amount; the user chooses which flexible categories to reduce. Essential expenses are never part of this alternative. Example: needs **₪200/month** out of ₪350 flexible.
- If none is available (e.g. B ≤ 0 and not enough flexible spending), the app shows a clear, nonjudgmental summary of the gap instead of suggestions.

## D5 — Rejected suggestions (Agreed 27 Dec 2026)
A rejection is stored with an **assumptions fingerprint** (hash of income, expenses with classifications, target, saved amount, deadline). The suggestion is hidden while the fingerprint is unchanged, and shown again when it changes or when the user presses "Compare Again".
Built 27 Dec 2026 for guests and accounts ("לא מתאים לי" / "להשוות שוב"). Only the latest rejection of each alternative is kept. The JS fingerprint equals the Python one, checked on 3,000 random budgets.

## D6 — Reassessment (Agreed 27 Dec 2026)
When inputs change, the assessment is recalculated. A confirmed plan is **never** replaced automatically; the app only flags "your plan needs review" if the plan no longer fits.
Built 27 Dec 2026. A confirmed plan is a monthly amount and the day it was confirmed. It is saved only after a confirmation, together with the goal amount, deadline or flexible expenses that come with it: all or nothing.
**The plan no longer fits** when one of these is true (and the goal isn't reached yet):
- The free balance is less than the monthly amount.
- What is missing is more than the monthly amount × the monthly savings still ahead. These are counted from the day the plan was confirmed, `planning_months(start, deadline) − planning_months(start, today)`. Counting from today would lose a month the day after confirming, and a plan on schedule would look late. This detail was added while building; **the team should confirm it**.

While the plan fits, the goal light is "on track" and suggestions are not shown.

## D7 — Contributions (Agreed 27 Dec 2026)
Each contribution has a unique ID generated when the form opens. Adding the same ID twice is a no-op (duplicate-click protection, T09). Contributions increase S, so G and R decrease.
Built 27 Dec 2026 for guests and accounts: each one has an amount above 0 and a date up to today, needs a goal, and can be removed after a confirmation. They stay when the goal is edited (one goal, rule 6). The goal form edits only the starting amount.

## D8 — Where calculations run (Decided 22 Nov 2026)
Calculations run **in the browser**, in a small JS module that mirrors the Python engine. The Python engine stays the reference implementation; both are checked against `tests/vectors.json`, so they can't drift apart. Built 27 Dec 2026 as `frontend/js/engine.js`; the tests also compare both engines on 3,000 random budgets. The app works without Flask (T12); Flask is needed only for optional AI explanations.

## D9 — Currency symbol (Proposed, needs team confirmation)
The user may choose how amounts are **shown**: ₪ (ILS, default) or $ (USD). This is a display label only:
- No conversion and no exchange rates. Stored amounts, calculations and test vectors are unchanged (still integer minor units; "agorot" in the code).
- `format_money(agorot, currency)` in `display.py` gives e.g. `₪1,234.50` / `$1,234.50`, `₪800` for whole amounts (".00" hidden, see D2), negative as `-₪200`.
- `parse_amount` ignores a ₪ or $ typed in the input.
- Changing the symbol does not change the assumptions fingerprint (D5) and does not trigger reassessment (D6).
Note: this narrows CLAUDE.md rule 8 ("currency switching" out of scope) to "currency conversion" out of scope; the spec in the claude.ai Project still needs the same update.

## D10 — Interface language (Decided 22 Nov 2026)
The app UI is in **Hebrew, right-to-left** (`<html lang="he" dir="rtl">`). Amounts are shown inside `dir="ltr"` so `₪1,234.50` never flips.

## D14 — Arabic and English as additional languages (Proposed, needs team confirmation)
On the first visit the user picks Hebrew, Arabic (right-to-left) or English (left-to-right); Hebrew stays the default (D10). A button on each page changes it later. The choice is saved in the browser, not in the account.
The Hebrew text is the key and `frontend/js/ar.js`, `en.js` hold the translations; `tests/js/i18n.test.js` fails if a text is missing. Text typed by the user is not translated. The two demo pages stay in Hebrew.

## D16 — "Is it worth buying?" (Proposed, needs team confirmation)
The user enters what they want to buy and its price. From income, expenses and saving (the goal's monthly amount,
or more if they saved more this month) the app says: fits now, maybe next month, in a few months, or check later.
It shows the numbers, says the decision is the user's, and saves nothing.

## D11 — Green light and goal celebration (Proposed, needs team confirmation)
`goal_light(status)` in `display.py` maps the `assess()` status to a light:

| Status | Light | What the user sees |
|---|---|---|
| Feasible | `on_track` | Steady green light, "בדרך ליעד" |
| Already Achieved (G = 0, so S ≥ T) | `celebrate` | Flashing green light, the message "הגעת ליעד! 🎉", and a celebration: party string lights, fireworks, confetti, emoji (🎉🎊) and the money rain |
| Not Feasible, Needs Updated Information | `off` | Neutral grey, "בואו נבדוק יחד את האפשרויות" |

- An unknown status raises `ValueError`.
- Display only: it never changes amounts, the fingerprint (D5) or a confirmed plan (D6).
- No red state. A goal that hasn't been reached yet is not shown as a failure (CLAUDE.md rule 9).
- The celebration plays only on the change to Already Achieved (`shouldCelebrate`, same rule as the money rain), lasts about 5.5 seconds and never blocks clicks.
- With `prefers-reduced-motion`, only the message and a steady green light are shown.
- **In-app setting "אנימציות חגיגה"** (default on): the user can turn the moving effects off even when the operating system's reduce-motion is not on. Stored in LocalStorage (`pocketwise.celebrations` = "off", the same key as the money rain setting from PR #11, so there is one switch for all effects). When off, the result is the same as reduced motion: the message and a steady green light, no lights, fireworks, confetti, emoji or money rain. All effects check `celebrationMotionAllowed()` in `frontend/js/motion-settings.js`.
- Files: `frontend/js/goal-light.js`, `frontend/js/party-lights.js`, `frontend/js/motion-settings.js`, `frontend/css/goal-light.css`; demo `frontend/demo/goal-light.html`.

Added (Proposed): the celebration also plays a short sound (soft fireworks, drums, applause, coins, a little trumpet), made in the browser. The celebrations setting turns it off too. The words are now warmer and ask about the next goal.

Changed 30 Dec 2026: every goal card shows its own light. `off` is amber and says "נדרשת התאמה": the free money, after the goals with higher priority, doesn't cover the monthly saving. Any goal that is reached gets the full celebration, once, when it happens.

Changed 31 Dec 2026: animations and sounds are two settings, each on its own. `pocketwise.celebrations` = "off" stops the moving effects only; `pocketwise.sounds` holds "on" or "off". Whoever had turned the old single setting off still hears nothing. Both are saved in the browser (not in the account), so they stay after a refresh and after signing in again there.

## D12 — User accounts with Supabase (Replaced by D13 on 27 Dec 2026)
Optional accounts so a user's data is kept across browsers and devices. Chosen by Rahaf: **Supabase Auth + Supabase Postgres**, called straight from the browser, so the site can stay on GitHub Pages with no Flask server to host. This replaces the Flask + PostgreSQL idea in `docs/V2-ACCOUNTS.md`.
- **Sign-up:** username, email, password (8–72 characters). Username 3–30 letters (Hebrew or English), digits, `.`, `-`, `_`; unique, case-insensitive. **Login:** email + password. **Logout**, **password reset** by email link, and **persistent sessions** (supabase-js keeps the session in this browser and refreshes it).
- **Passwords** are handled only by Supabase Auth (stored hashed by Supabase). PocketWise code never stores or logs them.
- **Errors never reveal whether an email is registered:** wrong login = "האימייל או הסיסמה לא נכונים."; the reset page always says "if there's an account, we sent a link".
- **Profile:** a `profiles` row (id = the auth user id, username, display currency) is created by a database trigger at sign-up.
- **Data:** `budgets` (monthly income), `expenses` (essential / flexible), `goals` (one per user, rule 6). Money is `bigint` agorot (rule 2).
- **Row Level Security** on every table: a signed-in user can read and change only rows where `user_id` (profiles: `id`) = `auth.uid()`. Anonymous visitors have no access. The browser never sends a `user_id`; the database fills it from the session. Checked by `supabase/tests/rls_test.sql`.
- **Guest mode stays:** without an account (or while Supabase isn't configured) data is saved in this browser only (`pocketwise.guest.v1`). Copying guest data into a new account is not built yet; it must ask the user first (rule 4).
- Only the public anon key may be in `frontend/js/supabase-config.js`. The service_role key never goes in the frontend or in git.

## D13 — User accounts with our own Flask server and Neon (Built 27 Dec 2026 on `feature/neon-server`, Dania and Nahla to confirm)
Chosen by Rahaf after finding Nahla's Neon project: one database for the team, reached only through our own server. Replaces D12. Details and next steps: `NEON-SERVER-PLAN.md`.
- **Sign-up:** username, email, password, with the same rules as D12. **Login:** email + password. The session lasts 30 days in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; the database keeps only its hash. **Logout** ends it on the server. **Delete account** asks for the password and removes all the user's data.
- **Passwords** are stored only as scrypt hashes. 5 wrong logins for the same email and network within 15 minutes block further tries until the time passes.
- **Own data only:** the server takes the user from the session and limits every query to that user (tested with two users).
- **Not available yet:** password reset and email confirmation, because both need an email service. So sign-up has to say when an email is already taken.
- **Changing the password** asks for the current one (same limit on wrong tries) and logs out every other browser.
- **Copying guest data:** when an account has no data and this browser holds a guest budget, the app offers to copy it. Nothing is copied without a yes, and an account that already has data is never overwritten. The guest copy stays in the browser until the user removes it in the settings.
- **Privacy page** (`frontend/privacy.html`): says what is stored and where. Update it whenever the stored data, the hosting or the people with database access change.
- **Guest mode stays.** A site without the server, such as GitHub Pages, works as guest-only.
- **Nahla's tables** in the Neon `dev` branch are not used or changed: they have no username or essential/flexible kind, allow several goals, and include features outside V1.

## Open
- D9 needs team confirmation.
- D11 needs team confirmation.
- D13 is built and tested locally; Dania and Nahla still need to confirm it. The tables exist in Neon `main` since 27 Dec 2026. Since 27 Dec 2026 the server is online on Railway and connected to Neon. Not done yet: password reset. The team should read the privacy page and choose a private contact address; for now it points to the public GitHub issues.
- Whether feasibility screen allows editing goal parameters inline (Stitch design does) or only via Edit Goal (spec).

## D17 (Proposed): monthly donut on the home page

The home page chart splits the monthly income between expenses and what stays free, always adding up to 100% (changed 30 Dec 2026: saving used to be a third slice, which could push the total past 100%). The monthly saving the goal needs and the amount missing for it are listed under the chart. When expenses alone are higher than the income, the chart is all expenses, an amber arc marks the uncovered part and the page calmly says how much, in soft amber and never red. With a goal, the page also shows the free money before and after saving for it. Colours were checked for colour blindness.

## D18 (Proposed): progress meter on the goal screen

The goal screen shows the percent saved, saved, left, total, the monthly saving (the confirmed plan, or the needed amount when it fits the budget) and the time left at that pace. With no monthly amount, no time is estimated. The status and the celebration stay with the goal light.

## D19 (Proposed): expense categories and planned budget

Each expense has a category (food, transport, clothes, going out, subscriptions, other) and each category may have a planned monthly budget. The budget screen compares them: a calm note from 90% of the budget and a soft amber one above it, never red or a warning sign (supportive tone); none when spending is exactly as planned (rent, for example) or without a budget. Actual means the monthly expenses already entered; there are no dated purchases. Database: 005_categories.sql, run before deploying.

Updated 29 Dec 2026: 26 categories, each with its own icon and colour, chosen from a grid. The six older ids are kept (food, transport, clothes, fun, subscriptions, other), some with a fuller name, so saved data is unchanged. The comparison is one line per category with a usage bar; budget warnings also show on the home page and right after adding an expense. Database: 007_more_categories.sql. Updated 29 Dec 2026: users add their own categories (name, colour, icon from the built-in set), change any category, and hide any except "other". Nothing is deleted: a hidden category keeps its expenses and still shows wherever money was spent. Database: 009_category_settings.sql.

## D20 (Proposed): Reward Yourself

When the goal is reached, the app suggests a small present: up to 20, 50, 100, 150 or 250 shekels by the free money of the month (up to 100, 300, 600, 1000, above), never more than the free money; with none, free ideas. Prices are our estimates. Choosing changes nothing. What the user says they paid is saved as a one-time expense in its own table (006_gifts.sql, run before deploying), not as a monthly expense.

## D21 (Proposed): dated one-time expenses and reports

Built 29 Dec 2026. An expense is either monthly (as before, no date) or one-time with a date. One-time expenses are kept in the table of bought presents (006), which gets a category and essential/flexible (008_one_time_expenses.sql, only adds columns). A month's budget comparison counts the monthly expenses and that month's one-time ones. The reports screen counts only recorded data: week, year and date-range reports hold one-time expenses and savings only, and a comparison is shown only when the earlier period has records. History of income and monthly expenses: D22.

Updated 30 Dec 2026: the home page's numbers for this month (free money, donut, total expenses) include the month's one-time expenses, as the assistant and the purchase check already did. The goals screen keeps judging goals by the monthly amounts and says separately what is free this month.

Updated 29 Dec 2026: the report can be saved as PDF through the browser's print window, and its expenses and savings downloaded as a CSV file that Excel opens. No library, and the files are made in the browser.

Updated 29 Dec 2026: month comparison, a six-month chart, changes by category and short insights. They use one-time expenses and savings only, the data that has dates. A month before the first record is "no data", not zero. Insights are fixed sentences filled from the numbers, in the calm tone of D19, with no advice about investing.

Updated 31 Dec 2026: both files download directly. Excel is a real XLSX (numbers and dates as such, right to left in Hebrew and Arabic) and replaces the CSV. The PDF is drawn on a canvas, so the browser lays out right-to-left text, and holds its pages as pictures: its text can't be selected or searched. Both are built from the same tables, with the chosen period's data. No library.

## D22 (Proposed): monthly history of income and fixed expenses

Built 29 Dec 2026. For each month the app keeps the monthly income and the fixed (monthly) expenses as they were. Any change updates the current month only; earlier months are never changed or removed, also when an expense is edited or deleted later. One-time expenses keep their own date and are not copied. A month with no change carries the record before it, and the reports say so. Nothing is filled in for months before the first record, which starts the first time the app is opened after this change. The server decides the month by Israel time, the guest browser by its own clock. A guest's earlier months are copied into a new account. Database: 010_monthly_history.sql, only adds a table.

Updated 29 Dec 2026: the history is used in the reports. A past month has its own report, a year includes the fixed expenses of its recorded months, and months are compared by income, total spending and category. The chart and table show dated expenses only for months before the history, and say so. A past month in the history can be corrected by the user (income, fixed expenses, and that month's one-time expenses). A correction changes that month only: a following month that had no record of its own first gets one with what it showed. The history keeps no plans, so a past month shows no planned saving.

## D23 (Proposed): several savings goals

Built 29 Dec 2026, on the request to manage goals side by side. This replaces "one active goal" (rule 6).
- The first goal stays where it was, with its plan, rejected suggestions and savings. Other goals are in new tables (011_multiple_goals.sql, only adds).
- Every goal is judged by the same `assess()`. By priority, each goal gets what is left of the monthly balance after the goals above it, so money is never given twice. A short goal shows the suggestions A, B and C for what is left for it; applying one is the user's own save.
- A saving belongs to one goal. When this month's savings would pass the free money, the app asks before adding.
- Archiving keeps the goal and its savings. Archiving the first goal moves it to the other goals; its plan and rejections end.
- A goal is completed when saved >= target; its date is the saving that reached it.
- Home page, "is it worth buying?" and reports count the savings of all goals.
## D24 (Proposed): checking a purchase, and the wishlist

Built 29 Dec 2026. Checking a price and keeping a wish change nothing in the budget.
- Free money before = advise() (D16) with all goals set aside. Green: the price fits it. Orange: it fits what is left after expenses and money already saved this month, so it takes from the saving. Red: more than that.
- What is missing is taken from the least important goal that gets money; its delay is missing / its monthly amount, rounded up.
- Estimated date: missing / (balance - what all goals ask), in months. None when nothing is left over.
- A purchase is recorded only after confirmation, as a one-time expense with the id of the check or the wish, so it is recorded once. A goal made for it has the same id: that part is not taken from the free money again, and the goal moves to the archive.
- The alert is shown inside the app (no push or email, rule 8). Pictures are shrunk to at most 24,000 characters.
## D25 (Proposed): PocketWise Assistant

Built 30 Dec 2026. A chat screen that answers from the user's own data with the app's existing calculations.
- No AI service, no network and no cost; nothing is sent anywhere and the conversation is not saved.
- It only reads. A change is made on the budget, goal or wishlist screen, by the user.
- Typed questions are matched to the ready ones by words; other questions get an honest "I can't answer that yet".
- Saving ideas touch flexible expenses only (rule 3); the example cut is 20%. A rejected suggestion stays hidden (D5).
- Connecting an external AI later needs the team's approval of cost and privacy first.

Updated 30 Dec 2026: typed questions also cover where most money goes, spending in one category, when a goal is reached, and a purchase with its price, checked like the home page's tool. Matching stays by words, with no AI service.

Updated 31 Dec 2026: a round button in the corner of every screen of the app opens the assistant.

## D26 (Proposed): saving challenges and badges

Weekly (7 days) and monthly (30 days) challenges: save an amount, keep one-time flexible expenses under an amount, keep the number of flexible purchases down, seven days of logging in a row (within two weeks; a day without spending can be checked in, so nobody buys to keep a streak), and a personal one. Progress is computed from the recorded savings and dated expenses, so monthly fixed expenses do not count. A saving challenge can't ask more than the period's share of the free money. Challenges never change the budget or the expenses. Badges follow the saved completion day (013_challenges.sql, run before deploying).

## D27 (Proposed): password reset by email

The code is built and stays off until the team approves an email service.
- A random link, kept only as a hash, works once for 30 minutes; a newer one replaces it. The token is after `#`, so it isn't logged.
- The answer is the same whether or not the account exists. At most 3 requests per email and network, 5 per email and 10 per network in 15 minutes.
- A reset logs out every browser.
- Email goes over HTTPS (Brevo or Resend), because Railway blocks SMTP below its Pro plan.
- To turn it on, in the host's settings only: `MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM`, `PUBLIC_URL`. Then name the service on the privacy page.
- Run `014_password_resets.sql` before deploying: changing a password also removes pending links.

## D28 (Proposed): several sources of income

Each income has a name, a category (salary, scholarship, family, other), an amount and a kind: fixed or one-time.
- The monthly income is the sum of the fixed ones. Goals and plans use it only, so a single payment never looks like a monthly habit.
- A one-time income has a date and counts in that month: home, budget, reports and the assistant.
- An income saved before this becomes one fixed source, so nothing is lost. Run `015_income_sources.sql` before deploying.

## D29 (Proposed): "What if?" simulator

A screen that compares now with a possible change: income up or down, less of a flexible expense, a planned purchase.
- It only calculates. Nothing is saved, and essential expenses are never offered for cutting.
- The chosen goal gets what is free each month after the goals above it. A purchase is added to what is still to be saved.

## D30 (Proposed): smart alerts on the home screen

Alerts from the user's own data: the month above the income, a category near or over its budget, a bill due within 3 days, the highest goal milestone (25/50/75/100%), and a week with no dated expense.
- Inside the app only: nothing is sent, so the V1 rule of no push notifications holds.
- "Got it" closes an alert in this browser until it says something new.
- A monthly expense may have a payment day (1 to 31). Run `016_expense_due_day.sql` before deploying.
