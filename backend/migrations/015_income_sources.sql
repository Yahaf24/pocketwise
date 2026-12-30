-- Separate sources of income (docs/DECISIONS.md, D28). budgets.monthly_income_agorot stays the sum of the fixed
-- ones; a one-time income counts only in the month of its date. An existing total becomes one source when the
-- list is first opened. A null name is shown as "monthly income" in the visitor's language.
create table income_sources (
    user_id       uuid   not null references users (id) on delete cascade,
    id            uuid   not null,
    name          text   check (char_length(name) between 1 and 60),
    category      text   not null check (category in ('salary', 'scholarship', 'family', 'other')),
    amount_agorot bigint not null check (amount_agorot between 1 and 1000000000),
    kind          text   not null check (kind in ('fixed', 'once')),
    received_on   date,
    created_at    timestamptz not null default now(),
    primary key (user_id, id),
    check ((kind = 'once') = (received_on is not null))
);
