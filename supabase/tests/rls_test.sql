-- PocketWise RLS check. Run in the Supabase SQL editor AFTER the migration.
-- It creates two fake users inside a transaction, acts as each one, checks that neither can see or change
-- the other's data, and then ROLLS BACK, so nothing is left behind.
-- Success: the last line shows "RLS OK". Any failure stops with an error that says which check failed.

begin;

-- Two test users (only inside this transaction). The trigger creates their profiles.
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-0000000000a1', 'rls-a@example.test', '{"username":"rls_user_a"}'),
       ('00000000-0000-0000-0000-0000000000b2', 'rls-b@example.test', '{"username":"rls_user_b"}');

do $$ begin
  if (select count(*) from public.profiles where id in ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2')) <> 2
  then raise exception 'FAIL: trigger did not create both profiles'; end if;
end $$;

-- ===== act as user A =====
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

insert into public.budgets (monthly_income_agorot) values (430000);
insert into public.expenses (name, amount_agorot, kind) values ('שכר דירה', 220000, 'essential');
insert into public.goals (name, target_agorot, deadline) values ('מחשב נייד', 600000, date '2027-06-20');

do $$ begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL: A sees other profiles'; end if;
  if (select count(*) from public.expenses) <> 1 then raise exception 'FAIL: A should see exactly 1 expense'; end if;
end $$;

-- A may not write a row that belongs to B.
do $$ begin
  begin
    insert into public.expenses (user_id, name, amount_agorot, kind)
    values ('00000000-0000-0000-0000-0000000000b2', 'x', 100, 'flexible');
    raise exception 'FAIL: A inserted an expense for B';
  exception when insufficient_privilege then null;  -- blocked by RLS: expected
  end;
end $$;

-- ===== act as user B =====
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

do $$
declare n int;
begin
  if (select count(*) from public.expenses) <> 0 then raise exception 'FAIL: B can read A''s expenses'; end if;
  if (select count(*) from public.budgets)  <> 0 then raise exception 'FAIL: B can read A''s income'; end if;
  if (select count(*) from public.goals)    <> 0 then raise exception 'FAIL: B can read A''s goal'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL: B sees other profiles'; end if;

  update public.budgets set monthly_income_agorot = 1 where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B changed A''s income'; end if;

  delete from public.expenses where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B deleted A''s expense'; end if;
end $$;

-- ===== not signed in =====
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.expenses;
    raise exception 'FAIL: anonymous visitor can read expenses';
  exception when insufficient_privilege then null;  -- expected
  end;
end $$;

reset role;
rollback;
-- Reached only if every check above passed (any failure stops the script with an error).
select 'RLS OK' as result;
