begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000081'),('a0000000-0000-4000-8000-000000000082');
update public.profiles set username='share_owner' where id='a0000000-0000-4000-8000-000000000081';
update public.profiles set username='share_editor' where id='a0000000-0000-4000-8000-000000000082';
insert into public.trips(id,owner_id,city_id,title,day_count,pace) values ('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000081','20000000-0000-4000-8000-000000000001','Together',3,'Balanced');
insert into public.google_trip_stops(trip_id,place_id,label) values ('b0000000-0000-4000-8000-000000000081','shared_place','Visit');
insert into public.google_wishlist_items(user_id,place_id,label) values ('a0000000-0000-4000-8000-000000000081','private_wish','Private');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000081',true);
select public.invite_to_trip('b0000000-0000-4000-8000-000000000081','share_editor');
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000082',true);
do $$ declare invitation uuid; rev bigint; begin
  if jsonb_array_length(public.get_sharing_state()->'sharedTrips')<>0 then raise exception 'Pending invite grants access'; end if;
  if exists(select 1 from public.google_trip_stops) then raise exception 'Pending invite reads stops'; end if;
  select (public.get_sharing_state()->'invitations'->0->>'id')::uuid into invitation;
  if invitation is null then raise exception 'Missing invitation'; end if;
  perform public.respond_to_invitation(invitation,true);
  if jsonb_array_length(public.get_sharing_state()->'sharedTrips')<>1 then raise exception 'Accepted shared trip missing'; end if;
  if jsonb_array_length(public.get_planner_state()->'state'->'trips')<>0 then raise exception 'Shared trip leaked into owner snapshot'; end if;
  if exists(select 1 from public.google_wishlist_items) then raise exception 'Owner wishlist exposed'; end if;
  perform public.get_trip_sharing('b0000000-0000-4000-8000-000000000081');
  update public.google_trip_stops set minutes=120,cost_won=15000;
  if not found then raise exception 'Editor cannot edit stop'; end if;
  insert into public.trip_budgets(trip_id,budget_won) values ('b0000000-0000-4000-8000-000000000081',50000);
  update public.trip_budgets set budget_won=70000 where trip_id='b0000000-0000-4000-8000-000000000081';
  if (select budget_won from public.trip_budgets where trip_id='b0000000-0000-4000-8000-000000000081')<>70000 then raise exception 'Editor cannot update budget amount'; end if;
  select revision into rev from public.trips where id='b0000000-0000-4000-8000-000000000081';
  perform public.save_shared_trip('b0000000-0000-4000-8000-000000000081','{"title":"Together","days":4,"start":"2026-12-10","pace":"Chill"}',rev,true);
  begin
    perform public.save_shared_trip('b0000000-0000-4000-8000-000000000081','{"title":"Stale","days":2,"pace":"Chill"}',rev,false);
    raise exception 'Stale editor overwrote settings';
  exception when serialization_failure then null; end;
  if (public.invite_to_trip('b0000000-0000-4000-8000-000000000081','share_owner')->>'error') is null then raise exception 'Editor invites'; end if;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000081',true);
select public.remove_trip_member('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000082');
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000082',true);
do $$ begin
  if exists(select 1 from public.google_trip_stops) or exists(select 1 from public.trip_budgets) then raise exception 'Removed editor retains access'; end if;
  begin
    perform public.get_trip_sharing('b0000000-0000-4000-8000-000000000081');
    raise exception 'Removed editor reads member names';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
