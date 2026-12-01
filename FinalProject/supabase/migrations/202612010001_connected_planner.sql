begin;
-- Private sessions use the existing normalized catalog, trip, and itinerary tables.
-- Version checks prevent a stale browser snapshot from replacing newer data.
alter table public.profiles add column planner_version bigint not null default 0;
alter table public.trip_locations add column selection_order integer not null default 0;

create function public.get_planner_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); result jsonb;
begin
  if caller is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select jsonb_build_object(
    'version', p.planner_version,
    'tripRevisions', coalesce((select jsonb_object_agg(t.id, t.revision) from public.trips t where t.owner_id = caller), '{}'::jsonb),
    'state', jsonb_build_object(
      'username', coalesce(p.username, ''),
      'wishlist', coalesce((select jsonb_agg(w.location_id order by w.created_at, w.location_id) from public.wishlist_items w where w.user_id = caller), '[]'::jsonb),
      'trips', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'days', t.day_count, 'start', coalesce(t.start_date::text, ''), 'pace', t.pace,
        'selected', coalesce((select jsonb_agg(l.location_id order by l.selection_order, l.id) from public.trip_locations l where l.trip_id = t.id), '[]'::jsonb),
        'schedule', (select jsonb_build_object(
          'review', i.needs_review,
          'stops', coalesce((select jsonb_agg(jsonb_build_object('placeId', l.location_id, 'day', d.day_number, 'duration', s.duration) order by d.day_number, s.position)
            from public.itinerary_items s join public.itinerary_days d on d.id = s.itinerary_day_id join public.trip_locations l on l.id = s.trip_location_id where d.itinerary_id = i.id), '[]'::jsonb),
          'unscheduled', coalesce((select jsonb_agg(jsonb_build_object('placeId', l.location_id, 'reason', u.reason) order by l.selection_order, l.id)
            from public.itinerary_unscheduled u join public.trip_locations l on l.id = u.trip_location_id where u.itinerary_id = i.id), '[]'::jsonb)
        ) from public.itineraries i where i.trip_id = t.id)
      ) order by t.created_at, t.id) from public.trips t where t.owner_id = caller), '[]'::jsonb)
    )
  ) into result from public.profiles p where p.id = caller;
  return result;
end $$;

create function public.save_planner_state(payload jsonb, expected_version bigint, expected_trip_revisions jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  caller uuid := auth.uid(); current_version bigint; current_revisions jsonb;
  t jsonb; stop jsonb; item jsonb; tid uuid; loc uuid; itinerary uuid; day_id uuid;
  existing public.trips; trip_ids uuid[] := '{}'; selected_ids uuid[]; scheduled_ids uuid[];
  start_day date; days integer; pos integer; day_number integer; minutes integer; travel integer; buffer integer;
  moment integer; times integer[]; positions integer[];
begin
  if caller is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  -- All saves for one owner serialize on their profile. Stable trip lock order
  -- also coordinates with editor writes and invitation operations.
  select planner_version into current_version from public.profiles where id = caller for no key update;
  if current_version is distinct from expected_version then raise exception 'Cloud data changed. Reload.' using errcode = '40001'; end if;
  perform id from public.trips where owner_id = caller order by id for update;
  select coalesce(jsonb_object_agg(id, revision), '{}'::jsonb) into current_revisions from public.trips where owner_id = caller;
  if current_revisions is distinct from expected_trip_revisions then raise exception 'Trips changed. Reload.' using errcode = '40001'; end if;
  if jsonb_typeof(payload) is distinct from 'object'
    or coalesce(payload->>'username','') !~ '^[A-Za-z0-9_]{3,30}$'
    or jsonb_typeof(payload->'wishlist') is distinct from 'array'
    or jsonb_typeof(payload->'trips') is distinct from 'array'
    or pg_column_size(payload) > 200000 then raise exception 'Invalid planner data' using errcode = '22023'; end if;
  if jsonb_array_length(payload->'trips') > 50 or jsonb_array_length(payload->'wishlist') > 100 then raise exception 'Planner limit reached' using errcode = '22023'; end if;
  update public.profiles set username = payload->>'username' where id = caller;
  -- This milestone only writes the six explicitly seeded demo places.
  -- Never reinterpret arbitrary provider results as verified locations.
  if exists(select 1 from jsonb_array_elements_text(payload->'wishlist') x(id)
    where not exists(select 1 from public.locations l where l.id = x.id::uuid and l.is_demo and l.city_id = '20000000-0000-4000-8000-000000000001')) then
    raise exception 'Unsupported wishlist place' using errcode = '22023'; end if;
  delete from public.wishlist_items where user_id = caller;
  insert into public.wishlist_items(user_id,location_id) select caller, value::uuid from jsonb_array_elements_text(payload->'wishlist');
  for t in select value from jsonb_array_elements(payload->'trips') loop
    tid := (t->>'id')::uuid; days := (t->>'days')::integer;
    if tid is null or tid = any(trip_ids) or days is null or days not between 1 and 14
      or coalesce(t->>'title','') = '' or length(t->>'title') > 80
      or coalesce(t->>'pace','') not in ('Chill','Balanced','Packed')
      or jsonb_typeof(t->'selected') is distinct from 'array' then raise exception 'Invalid trip' using errcode = '22023'; end if;
    trip_ids := array_append(trip_ids,tid);
    start_day := nullif(t->>'start','')::date;
    select * into existing from public.trips where id = tid;
    if existing.id is not null and (existing.owner_id <> caller or existing.city_id <> '20000000-0000-4000-8000-000000000001') then
      raise exception 'Only your own supported trips can be saved' using errcode = '42501'; end if;
    if existing.id is null then
      insert into public.trips(id,owner_id,city_id,title,start_date,end_date,day_count,pace,enabled_modes)
        values(tid,caller,'20000000-0000-4000-8000-000000000001',t->>'title',start_day,start_day + days - 1,days,t->>'pace',array['walking']);
    else
      update public.trips set title=t->>'title',start_date=start_day,end_date=start_day+days-1,day_count=days,pace=t->>'pace' where id=tid;
    end if;
    select coalesce(array_agg(value::uuid),'{}'::uuid[]) into selected_ids from jsonb_array_elements_text(t->'selected');
    if cardinality(selected_ids) > 100 or cardinality(selected_ids) <> (select count(distinct x) from unnest(selected_ids) x)
      or exists(select 1 from unnest(selected_ids) x where not exists(select 1 from public.locations l where l.id=x and l.is_demo and l.city_id='20000000-0000-4000-8000-000000000001')) then
      raise exception 'Invalid selected places' using errcode = '22023'; end if;
    delete from public.itineraries where trip_id=tid;
    -- Keep trip-location identities and their author information stable.
    delete from public.trip_locations where trip_id=tid and not(location_id=any(selected_ids));
    insert into public.trip_locations(trip_id,location_id,added_by,selection_order)
      select tid,x.id,caller,x.ord::integer from unnest(selected_ids) with ordinality x(id,ord)
      on conflict(trip_id,location_id) do update set selection_order=excluded.selection_order;
    if t->'schedule' is not null and t->'schedule' <> 'null'::jsonb then
      if jsonb_typeof(t->'schedule'->'stops') is distinct from 'array'
        or jsonb_typeof(t->'schedule'->'unscheduled') is distinct from 'array'
        or jsonb_typeof(t->'schedule'->'review') is distinct from 'boolean'
        or jsonb_array_length(t->'schedule'->'stops') + jsonb_array_length(t->'schedule'->'unscheduled') <> cardinality(selected_ids) then
        raise exception 'Invalid schedule' using errcode = '22023'; end if;
      insert into public.itineraries(trip_id,input_revision,input_snapshot,generation_method,generated_by,needs_review)
        select tid,revision,t-'schedule','basic',caller,(t->'schedule'->>'review')::boolean from public.trips where id=tid returning id into itinerary;
      for day_number in 1..days loop
        insert into public.itinerary_days(itinerary_id,trip_id,day_number,date) values(itinerary,tid,day_number,start_day+day_number-1);
      end loop;
      scheduled_ids := '{}'; times := array_fill(540,array[days]); positions := array_fill(0,array[days]);
      buffer := case t->>'pace' when 'Chill' then 30 when 'Packed' then 10 else 20 end;
      for stop in select value from jsonb_array_elements(t->'schedule'->'stops') loop
        loc := (stop->>'placeId')::uuid; day_number := (stop->>'day')::integer; minutes := (stop->>'duration')::integer;
        if loc is null or not(loc=any(selected_ids)) or loc=any(scheduled_ids) or day_number is null or day_number not between 1 and days
          or minutes is null or minutes not between 1 and 540 then raise exception 'Invalid scheduled stop' using errcode = '22023'; end if;
        scheduled_ids := array_append(scheduled_ids,loc);
        pos := positions[day_number]+1; positions[day_number] := pos;
        travel := case when pos=1 then 0 else 20 end;
        moment := times[day_number] + case when pos=1 then 0 else travel+buffer end;
        if moment+minutes > 1440 or (moment+minutes > 1080 and not (t->'schedule'->>'review')::boolean) then raise exception 'Schedule exceeds the daily window' using errcode = '22023'; end if;
        times[day_number] := moment+minutes;
        select id into day_id from public.itinerary_days where itinerary_id=itinerary and itinerary_days.day_number=day_number;
        insert into public.itinerary_items(itinerary_day_id,trip_id,trip_location_id,position,start_time,duration,incoming_travel_minutes,incoming_mode,travel_data_source,travel_data_status)
          select day_id,tid,id,pos, time '00:00' + moment*interval '1 minute',minutes,travel,'walking','fixed demo placeholder','approximate'
          from public.trip_locations where trip_id=tid and location_id=loc;
      end loop;
      for item in select value from jsonb_array_elements(t->'schedule'->'unscheduled') loop
        loc := (item->>'placeId')::uuid;
        if loc is null or not(loc=any(selected_ids)) or loc=any(scheduled_ids) or length(btrim(coalesce(item->>'reason',''))) not between 1 and 300 then
          raise exception 'Invalid unscheduled place' using errcode = '22023'; end if;
        scheduled_ids := array_append(scheduled_ids,loc);
        insert into public.itinerary_unscheduled(itinerary_id,trip_id,trip_location_id,reason)
          select itinerary,tid,id,item->>'reason' from public.trip_locations where trip_id=tid and location_id=loc;
      end loop;
    end if;
  end loop;
  delete from public.trips where owner_id=caller and not(id=any(trip_ids));
  update public.profiles set planner_version=planner_version+1 where id=caller;
  return public.get_planner_state();
end $$;

-- Shared database counters work across Vercel instances; failed provider calls count.
create table private.blog_search_limits (
  bucket text primary key, window_start timestamptz not null, attempts integer not null
);
alter table private.blog_search_limits enable row level security;
revoke all on private.blog_search_limits from public,anon,authenticated;
create function public.claim_blog_search() returns boolean
language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); n integer; bucket_name text; period interval; max_calls integer;
begin
  if caller is null then raise exception 'Sign in first' using errcode='42501'; end if;
  -- A project-wide daily ceiling bounds key usage even across anonymous sessions.
  for bucket_name,period,max_calls in select * from (values
    ('global:day',interval '1 day',1000),
    ('user:'||caller::text||':day',interval '1 day',100),
    ('user:'||caller::text||':minute',interval '1 minute',10)
  ) as limits(bucket,window_size,cap) loop
    insert into private.blog_search_limits(bucket,window_start,attempts) values(bucket_name,clock_timestamp(),1)
      on conflict(bucket) do update set
        attempts=case when blog_search_limits.window_start < clock_timestamp()-period then 1 else least(blog_search_limits.attempts+1,max_calls+1) end,
        window_start=case when blog_search_limits.window_start < clock_timestamp()-period then clock_timestamp() else blog_search_limits.window_start end
      returning attempts into n;
    if n > max_calls then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.get_planner_state(),public.save_planner_state(jsonb,bigint,jsonb),public.claim_blog_search() from public,anon,authenticated;
grant execute on function public.get_planner_state(),public.save_planner_state(jsonb,bigint,jsonb),public.claim_blog_search() to authenticated;
commit;
