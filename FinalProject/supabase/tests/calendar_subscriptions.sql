begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000091'),('a0000000-0000-4000-8000-000000000092');
insert into public.trips(id,owner_id,city_id,title,day_count,pace) values ('b0000000-0000-4000-8000-000000000091','a0000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000001','Subscription test',2,'Balanced');
insert into public.trip_members(trip_id,user_id,role) values ('b0000000-0000-4000-8000-000000000091','a0000000-0000-4000-8000-000000000092','editor');
insert into public.google_trip_stops(trip_id,place_id,label,minutes,cost_won,planned_day,stop_order) values ('b0000000-0000-4000-8000-000000000091','calendar_test_place','Museum',120,10000,2,0);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000091',true);
do $$ declare secret text; begin
  secret:=public.manage_calendar_subscription('b0000000-0000-4000-8000-000000000091',true);
  perform set_config('test.calendar_token',secret,true);
  if secret !~ '^[0-9a-f]{64}$' then raise exception 'Invalid secret'; end if;
  if not public.calendar_subscription_enabled('b0000000-0000-4000-8000-000000000091') then raise exception 'Not enabled'; end if;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000092',true);
do $$ begin
  begin
    perform public.manage_calendar_subscription('b0000000-0000-4000-8000-000000000091',false);
    raise exception 'Editor disabled owner link';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if exists(select 1 from private.trip_calendar_links where token_hash=current_setting('test.calendar_token') or length(token_hash)<>64) then raise exception 'Token stored in plaintext'; end if;
end $$;
set local role anon;
do $$ declare payload jsonb; begin
  payload:=public.read_trip_calendar(current_setting('test.calendar_token'));
  if payload->'trip'->>'title' is distinct from 'Subscription test' then raise exception 'Feed unavailable'; end if;
  if payload->'places'->0->>'label' is distinct from 'Museum' or (payload->'places'->0->>'cost_won')::integer is distinct from 10000 or (payload->'places'->0->>'planned_day')::integer is distinct from 2 then raise exception 'Stop details missing'; end if;
  if payload->'trip' ? 'owner_id' then raise exception 'Owner leaked'; end if;
  if public.read_trip_calendar(repeat('0',64)) is not null or public.read_trip_calendar('bad') is not null then raise exception 'Invalid token accepted'; end if;
  begin
    perform public.manage_calendar_subscription('b0000000-0000-4000-8000-000000000091',true);
    raise exception 'Anonymous managed subscription';
  exception when insufficient_privilege then null; end;
  begin
    perform * from private.trip_calendar_links;
    raise exception 'Anonymous direct table read allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.trips set title='Updated trip' where id='b0000000-0000-4000-8000-000000000091';
set local role anon;
do $$ begin
  if public.read_trip_calendar(current_setting('test.calendar_token'))->'trip'->>'title' is distinct from 'Updated trip' then raise exception 'Feed stale'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000091',true);
do $$ begin
  perform set_config('test.old_calendar_token',current_setting('test.calendar_token'),true);
  perform set_config('test.calendar_token',public.manage_calendar_subscription('b0000000-0000-4000-8000-000000000091',true),true);
end $$;
reset role;
set local role anon;
do $$ begin
  if public.read_trip_calendar(current_setting('test.old_calendar_token')) is not null then raise exception 'Rotation kept old link'; end if;
  if public.read_trip_calendar(current_setting('test.calendar_token')) is null then raise exception 'Rotation lost new link'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000091',true);
select public.manage_calendar_subscription('b0000000-0000-4000-8000-000000000091',false);
reset role;
set local role anon;
do $$ begin
  if public.read_trip_calendar(current_setting('test.calendar_token')) is not null then raise exception 'Disabled link works'; end if;
end $$;
reset role;
rollback;
