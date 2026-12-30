-- The day of the month a monthly bill or subscription is paid, for the reminder (docs/DECISIONS.md, D30).
alter table expenses add column due_day smallint check (due_day between 1 and 31);
