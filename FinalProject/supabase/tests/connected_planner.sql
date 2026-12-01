begin;
insert into auth.users(id) values ('a1000000-0000-4000-8000-000000000001'),('a1000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select public.save_planner_state('{"username":"connected_owner","wishlist":["40000000-0000-4000-8000-000000000001"],"trips":[{"id":"b1000000-0000-4000-8000-000000000001","title":"Connected trip","days":3,"start":"2026-12-31","pace":"Balanced","selected":["40000000-0000-4000-8000-000000000001","40000000-0000-4000-8000-000000000002"],"schedule":{"review":false,"stops":[{"placeId":"40000000-0000-4000-8000-000000000001","day":1,"duration":120}],"unscheduled":[{"placeId":"40000000-0000-4000-8000-000000000002","reason":"Removed from schedule."}]}}]}',0,'{}');
do $$ declare loaded jsonb; begin
  loaded := public.get_planner_state();
  if loaded->>'version' <> '1' or loaded#>>'{state,trips,0,start}' <> '2026-12-31'
    or loaded#>>'{state,trips,0,schedule,stops,0,duration}' <> '120'
    or loaded#>>'{state,trips,0,schedule,unscheduled,0,reason}' <> 'Removed from schedule.' then raise exception 'FAIL: planner round trip'; end if;
  if (select end_date from public.trips where id='b1000000-0000-4000-8000-000000000001') <> '2027-01-02'::date then raise exception 'FAIL: inclusive end date'; end if;
  begin
    perform public.save_planner_state(loaded->'state',0,loaded->'tripRevisions');
    raise exception 'FAIL: stale write accepted';
  exception when serialization_failure then null; end;
  begin
    update public.profiles set planner_version=999 where id=auth.uid();
    raise exception 'FAIL: client rewrote planner version';
  exception when insufficient_privilege then null; end;
  -- Adding a stop from outside the selection fails and rolls back the entire write.
  begin
    perform public.save_planner_state(jsonb_set(loaded->'state','{trips,0,schedule,stops,0,placeId}','"40000000-0000-4000-8000-000000000003"'),1,loaded->'tripRevisions');
    raise exception 'FAIL: invalid schedule accepted';
  exception when invalid_parameter_value then null; end;
  if public.get_planner_state() <> loaded then raise exception 'FAIL: rejected save changed state'; end if;
  -- An editor updating a trip must also invalidate an older owner snapshot.
  update public.trips set title='Concurrent edit' where id='b1000000-0000-4000-8000-000000000001';
  begin
    perform public.save_planner_state(loaded->'state',1,loaded->'tripRevisions');
    raise exception 'FAIL: concurrent trip change overwritten';
  exception when serialization_failure then null; end;
  loaded := public.get_planner_state();
  perform public.save_planner_state(loaded->'state',1,loaded->'tripRevisions');
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
do $$ declare loaded jsonb; n integer; begin
  loaded := public.get_planner_state();
  if loaded#>'{state,trips}' <> '[]'::jsonb or loaded#>'{state,wishlist}' <> '[]'::jsonb then raise exception 'FAIL: outsider data leak'; end if;
  begin
    perform public.save_planner_state('{"username":"connected_outsider","wishlist":[],"trips":[{"id":"b1000000-0000-4000-8000-000000000001","title":"Hijacked","days":3,"start":"","pace":"Balanced","selected":[]}]}',0,'{}');
    raise exception 'FAIL: trip hijacked';
  exception when insufficient_privilege then null; end;
  for n in 1..10 loop
    if not public.claim_blog_search() then raise exception 'FAIL: search blocked too soon'; end if;
  end loop;
  if public.claim_blog_search() then raise exception 'FAIL: search rate limit bypassed'; end if;
end $$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
do $$ declare loaded jsonb; begin
  loaded := public.get_planner_state();
  perform public.save_planner_state(jsonb_set(loaded->'state','{trips}','[]'),2,loaded->'tripRevisions');
  if exists(select 1 from public.itineraries where trip_id='b1000000-0000-4000-8000-000000000001') then raise exception 'FAIL: trip cascade'; end if;
  if (select count(*) from public.wishlist_items) <> 1 then raise exception 'FAIL: trip delete removed wishlist'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.get_planner_state(); raise exception 'FAIL: anon reads planner'; exception when insufficient_privilege then null; end;
  begin perform public.claim_blog_search(); raise exception 'FAIL: anon claims search'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'Connected planner checks passed; fixtures rolled back.' as result;
