begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000071'),('a0000000-0000-4000-8000-000000000072');
insert into public.trips(id,owner_id,city_id,title,day_count) values
 ('b0000000-0000-4000-8000-000000000071','a0000000-0000-4000-8000-000000000071','20000000-0000-4000-8000-000000000001','Budget fixture',1);
insert into public.google_trip_stops(id,trip_id,place_id,label) values
 ('c0000000-0000-4000-8000-000000000071','b0000000-0000-4000-8000-000000000071','budget_place','My visit');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000071',true);
insert into public.trip_budgets(trip_id,budget_won) values ('b0000000-0000-4000-8000-000000000071',50000);
-- PostgREST upsert updates every submitted column, including trip_id.
-- Reproduce the rejected request and verify an amount-only update succeeds.
do $$ begin
  begin
    insert into public.trip_budgets(trip_id,budget_won) values ('b0000000-0000-4000-8000-000000000071',60000)
      on conflict(trip_id) do update set trip_id=excluded.trip_id,budget_won=excluded.budget_won;
    raise exception 'Trip identity unexpectedly writable';
  exception when insufficient_privilege then null; end;
end $$;
update public.trip_budgets set budget_won=60000 where trip_id='b0000000-0000-4000-8000-000000000071';
do $$ begin
  if (select budget_won from public.trip_budgets where trip_id='b0000000-0000-4000-8000-000000000071')<>60000 then raise exception 'Amount-only save failed'; end if;
end $$;
update public.trip_budgets set budget_won=50000 where trip_id='b0000000-0000-4000-8000-000000000071';
update public.google_trip_stops set cost_won=20000 where id='c0000000-0000-4000-8000-000000000071';
do $$ begin
  if (select cost_won from public.google_trip_stops where id='c0000000-0000-4000-8000-000000000071') <> 20000 then raise exception 'Owner cost not saved'; end if;
  begin
    update public.google_trip_stops set cost_won=-1;
    raise exception 'Negative price accepted';
  exception when check_violation then null; end;
  begin
    update public.trip_budgets set budget_won=1000000001;
    raise exception 'Oversized budget accepted';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000072',true);
do $$ begin
  if exists(select 1 from public.trip_budgets) then raise exception 'Outsider reads budget'; end if;
  update public.google_trip_stops set cost_won=1;
  update public.trip_budgets set budget_won=1;
  begin
    insert into public.trip_budgets(trip_id,budget_won) values ('b0000000-0000-4000-8000-000000000071',1)
      on conflict(trip_id) do update set budget_won=excluded.budget_won;
    raise exception 'Outsider upserts budget';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000071',true);
do $$ begin
  if (select budget_won from public.trip_budgets) <> 50000 then raise exception 'Outsider changed budget'; end if;
  if (select cost_won from public.google_trip_stops) <> 20000 then raise exception 'Outsider changed cost'; end if;
end $$;
update public.google_trip_stops set cost_won=0;
update public.google_trip_stops set cost_won=null;
insert into public.trip_budgets(trip_id,budget_won) values ('b0000000-0000-4000-8000-000000000071',null)
  on conflict(trip_id) do update set budget_won=excluded.budget_won;
delete from public.trips where id='b0000000-0000-4000-8000-000000000071';
reset role;
do $$ begin
  if exists(select 1 from public.trip_budgets) then raise exception 'Budget did not cascade'; end if;
end $$;
set local role anon;
do $$ begin
  begin
    perform * from public.trip_budgets;
    raise exception 'Anon reads budgets';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
