-- What the monthly income and monthly (fixed) expenses were in each month (D22). One row per user and month.
-- Only the current month's row is ever updated, so earlier months stay as they were.
-- One-time expenses have their own date (gifts, 008) and are not copied here.
create table monthly_history (
    user_id       uuid   not null references users (id) on delete cascade,
    month         date   not null check (extract(day from month) = 1),
    income_agorot bigint not null check (income_agorot between 0 and 1000000000),
    expenses      jsonb  not null,
    primary key (user_id, month)
);
