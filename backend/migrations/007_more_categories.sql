-- More expense categories (docs/DECISIONS.md, D19). The server checks the list (backend/app/budget.py);
-- the database only checks that a category looks like an id. No rows are changed, so existing data stays as it is.
alter table expenses drop constraint expenses_category_check,
  add constraint expenses_category_check check (category ~ '^[a-z0-9_-]{1,40}$');

alter table category_budgets drop constraint category_budgets_category_check,
  add constraint category_budgets_category_check check (category ~ '^[a-z0-9_-]{1,40}$');
