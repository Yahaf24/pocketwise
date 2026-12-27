# Setting up Supabase for PocketWise accounts (D12)

Until these steps are done, the site works in guest mode only, and the account pages say accounts aren't connected yet.

## 1. Create the project (owner does this)
1. Sign in at https://supabase.com and create a new project (free plan is enough). Pick a region close to Israel (e.g. Frankfurt).
2. Keep the database password in a password manager. It is **not** needed in this repo.

## 2. Create the tables and security rules
1. In the project: **SQL Editor → New query**.
2. Paste all of `supabase/migrations/20261220000000_auth_profiles_budget.sql` and run it.
3. New query: paste `supabase/tests/rls_test.sql` and run it. The result must be **`RLS OK`**. It creates two test users inside a transaction and rolls back, so nothing is left behind.

## 3. Auth settings
**Authentication → URL Configuration**
- Site URL: `https://yahaf24.github.io/pocketwise/`
- Redirect URLs (add both):
  - `https://yahaf24.github.io/pocketwise/auth/*`
  - `http://localhost:8000/auth/*` (for testing on your computer)

**Authentication → Providers → Email**: keep "Confirm email" on.

Optional: **Authentication → Emails** to write the confirmation and reset emails in Hebrew. Supabase's built-in email service sends only a few emails per hour; that is fine for a class demo.

## 4. Connect the site
**Project Settings → API**: copy the Project URL and the **anon / publishable** key into `frontend/js/supabase-config.js`:

```js
export const SUPABASE_URL = "https://xxxx.supabase.co";
export const SUPABASE_ANON_KEY = "...";
```

The anon key is meant to be public; RLS protects the data. **Never** copy the `service_role` / secret key into the site or into git. A test (`test_no_secret_key_in_the_frontend`) fails if the service_role key is put in the config.

## 5. Try the whole flow
Serve the site (`python -m http.server 8000 --directory frontend`) and open http://localhost:8000/auth/signup.html:
1. Sign up with a username, your email and a password → "שלחנו לכם מייל" message.
2. Click the link in the email → you land on the login page. Log in → "החשבון שלי" shows your username.
3. Reload the page → still logged in (persistent session).
4. Log out → back on the login page.
5. "שכחתי סיסמה" → email link → choose a new password → logged in.
6. Wrong password → "האימייל או הסיסמה לא נכונים."
7. In the Supabase **Table Editor**: `profiles` has your row; RLS is shown as enabled on all four tables.
