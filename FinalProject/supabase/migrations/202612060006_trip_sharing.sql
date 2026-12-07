begin;
-- Saved Google places and trip budgets are collaborative; wishlists stay private.
drop policy google_stops_owner on public.google_trip_stops;
drop policy google_stops_edit_owner on public.google_trip_stops;
create policy google_stops_members_read on public.google_trip_stops for select to authenticated using (private.can_access_trip(trip_id));
create policy google_stops_members_delete on public.google_trip_stops for delete to authenticated using (private.can_access_trip(trip_id));
create policy google_stops_members_update on public.google_trip_stops for update to authenticated using (private.can_access_trip(trip_id)) with check (private.can_access_trip(trip_id));
create policy google_stops_members_insert on public.google_trip_stops for insert to authenticated with check (private.can_access_trip(trip_id) and exists(select 1 from public.trips t where t.id=trip_id and google_trip_stops.day<=t.day_count));
drop policy trip_budget_owner on public.trip_budgets;
create policy trip_budget_members on public.trip_budgets for all to authenticated
  using (private.can_access_trip(trip_id)) with check (private.can_access_trip(trip_id));
revoke update on public.trip_budgets from authenticated;
grant update(budget_won) on public.trip_budgets to authenticated;

-- Only return invitation metadata addressed to the caller and accepted shared
-- trips. Never add shared trips to the owner's destructive snapshot-save API.
create function public.get_sharing_state() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  return jsonb_build_object(
    'sharedTrips',coalesce((select jsonb_agg(jsonb_build_object(
      'id',t.id,'title',t.title,'days',coalesce(t.day_count,3),'start',coalesce(t.start_date::text,''),'pace',t.pace,
      'selected','[]'::jsonb,'access','editor','revision',t.revision,'ownerName',p.username,
      'schedule',(select jsonb_build_object('stops','[]'::jsonb,'unscheduled','[]'::jsonb,'review',i.needs_review) from public.itineraries i where i.trip_id=t.id)
    ) order by t.created_at,t.id) from public.trips t join public.trip_members m on m.trip_id=t.id
      join public.profiles p on p.id=t.owner_id where m.user_id=auth.uid() and t.owner_id<>auth.uid()),'[]'::jsonb),
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'title',t.title,'inviter',p.username,'created_at',i.created_at) order by i.created_at desc)
      from public.trip_invitations i join public.trips t on t.id=i.trip_id join public.profiles p on p.id=i.inviter_id
      where i.invitee_id=auth.uid() and i.status='pending' and i.inviter_id=t.owner_id),'[]'::jsonb)
  );
end $$;

create function public.get_trip_sharing(target_trip uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not private.can_access_trip(target_trip) then raise exception 'Trip unavailable' using errcode='42501'; end if;
  return jsonb_build_object(
    'owner',(select jsonb_build_object('id',p.id,'username',p.username) from public.trips t join public.profiles p on p.id=t.owner_id where t.id=target_trip),
    'members',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'username',p.username) order by m.joined_at,p.id)
      from public.trip_members m join public.profiles p on p.id=m.user_id where m.trip_id=target_trip),'[]'::jsonb),
    'pending',case when private.owns_trip(target_trip) then coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'username',p.username) order by i.created_at)
      from public.trip_invitations i join public.profiles p on p.id=i.invitee_id where i.trip_id=target_trip and i.status='pending'),'[]'::jsonb) else '[]'::jsonb end
  );
end $$;

create function public.remove_trip_member(target_trip uuid,target_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
  select owner_id into owner from public.trips where id=target_trip for update;
  if auth.uid() is null or owner is null or (owner<>auth.uid() and target_user<>auth.uid()) then
    raise exception 'Only the owner can remove other members' using errcode='42501'; end if;
  delete from public.trip_members where trip_id=target_trip and user_id=target_user;
  if not found then raise exception 'Member unavailable' using errcode='42501'; end if;
end $$;

create function public.save_shared_trip(target_trip uuid,settings jsonb,expected_revision bigint,save_preview boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare existing public.trips; days integer; start_day date;
begin
  select * into existing from public.trips where id=target_trip for update;
  if existing.id is null or not private.can_access_trip(target_trip) then raise exception 'Trip unavailable' using errcode='42501'; end if;
  if existing.revision is distinct from expected_revision then raise exception 'Trip changed. Refresh shared trips before saving.' using errcode='40001'; end if;
  if jsonb_typeof(settings) is distinct from 'object' or coalesce(settings->>'title','')='' or length(settings->>'title')>80
    or coalesce(settings->>'pace','') not in ('Chill','Balanced','Packed') or save_preview is null then
    raise exception 'Invalid trip settings' using errcode='22023'; end if;
  days:=(settings->>'days')::integer; start_day:=nullif(settings->>'start','')::date;
  if days is null or days not between 1 and 14 then raise exception 'Invalid trip length' using errcode='22023'; end if;
  if (existing.title,existing.day_count,existing.start_date,existing.pace) is distinct from (settings->>'title',days,start_day,settings->>'pace') then
    update public.trips set title=settings->>'title',day_count=days,start_date=start_day,end_date=start_day+days-1,pace=settings->>'pace' where id=target_trip;
  end if;
  if save_preview then
    insert into public.itineraries(trip_id,input_revision,input_snapshot,generation_method,generated_by,needs_review)
      select id,revision,jsonb_build_object('selected','[]'::jsonb),'basic',auth.uid(),false from public.trips where id=target_trip
      on conflict(trip_id) do update set input_revision=excluded.input_revision,needs_review=false,generated_by=excluded.generated_by;
  end if;
end $$;
revoke all on function public.get_sharing_state(),public.get_trip_sharing(uuid),public.remove_trip_member(uuid,uuid),public.save_shared_trip(uuid,jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.get_sharing_state(),public.get_trip_sharing(uuid),public.remove_trip_member(uuid,uuid),public.save_shared_trip(uuid,jsonb,bigint,boolean) to authenticated;
commit;
