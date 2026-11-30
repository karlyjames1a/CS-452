-- Run once in Supabase SQL Editor as postgres. All changes are transactional.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text check (username ~ '^[A-Za-z0-9_]{3,30}$'),
  username_normalized text generated always as (lower(username)) stored unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create function private.provision_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id) values (new.id);
  return new;
end $$;
revoke all on function private.provision_profile() from public, anon, authenticated;
create trigger provision_profile after insert on auth.users
for each row execute function private.provision_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create table public.countries (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{2}$'),
  name_en text not null, name_local text
);
create table public.cities (
  id uuid primary key default gen_random_uuid(),
  country_id uuid not null references public.countries(id),
  name_local text not null, name_romanized text, name_en text not null,
  timezone text not null,
  latitude numeric check (latitude between -90 and 90),
  longitude numeric check (longitude between -180 and 180),
  unique(country_id, name_local)
);
create table public.categories (
  id uuid primary key default gen_random_uuid(), slug text not null unique,
  name_en text not null
);
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities(id),
  category_id uuid references public.categories(id),
  name_local text, name_romanized text, name_en text,
  summary_en text, summary_provenance text, address text,
  latitude numeric check (latitude between -90 and 90),
  longitude numeric check (longitude between -180 and 180),
  resolution_status text not null default 'unresolved'
    check (resolution_status in ('unresolved','ambiguous','confirmed')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (coalesce(name_local, name_en, name_romanized) is not null),
  check ((latitude is null) = (longitude is null)),
  check (resolution_status <> 'confirmed' or latitude is not null)
);
create table public.location_provider_refs (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  provider text not null, provider_place_id text not null, provider_url text,
  unique(provider, provider_place_id)
);
create table public.blog_sources (
  id uuid primary key default gen_random_uuid(), provider text not null,
  source_url text not null unique, title text, snippet text, author text,
  published_date date, fetched_at timestamptz not null default now()
);
create table public.location_sources (
  location_id uuid references public.locations(id) on delete cascade,
  blog_source_id uuid references public.blog_sources(id) on delete cascade,
  supporting_excerpt text,
  match_status text not null default 'candidate' check (match_status in ('candidate','confirmed','rejected')),
  primary key(location_id, blog_source_id)
);
create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  location_id uuid not null references public.locations(id), private_note text,
  created_at timestamptz not null default now(), unique(user_id, location_id)
);
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  city_id uuid not null references public.cities(id),
  title text not null check (length(btrim(title)) between 1 and 120),
  start_date date, end_date date, day_count integer check (day_count between 1 and 14),
  pace text not null default 'Balanced' check (pace in ('Chill','Balanced','Packed')),
  enabled_modes text[] not null default array['walking','public_transit'],
  daily_start time not null default '09:00', daily_end time not null default '18:00',
  starting_location_id uuid references public.locations(id),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((start_date is null) = (end_date is null)),
  check (end_date >= start_date),
  check (start_date is null or (day_count is not null and day_count = end_date - start_date + 1)),
  check (daily_end > daily_start),
  check (cardinality(enabled_modes) between 1 and 3 and enabled_modes <@ array['walking','public_transit','driving']::text[] and array_position(enabled_modes, null) is null)
);
create table public.trip_members (
  trip_id uuid references public.trips(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  role text not null default 'editor' check (role = 'editor'),
  joined_at timestamptz not null default now(), primary key(trip_id, user_id)
);
create table public.trip_invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  invitee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','revoked')),
  created_at timestamptz not null default now(), responded_at timestamptz,
  check (inviter_id <> invitee_id)
);
create unique index one_pending_invitation on public.trip_invitations(trip_id, invitee_id) where status = 'pending';
create table public.trip_locations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  location_id uuid not null references public.locations(id),
  added_by uuid not null default auth.uid() references public.profiles(id),
  visit_duration integer check (visit_duration between 1 and 540), shared_notes text,
  unique(trip_id, location_id), unique(id, trip_id)
);
create table public.itineraries (
  id uuid primary key default gen_random_uuid(), trip_id uuid not null unique references public.trips(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0), input_revision bigint not null,
  input_snapshot jsonb not null, generation_method text not null check (generation_method in ('basic','fixture','openai')),
  needs_review boolean not null default false,
  generated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(id, trip_id)
);
create table public.itinerary_days (
  id uuid primary key default gen_random_uuid(), itinerary_id uuid not null,
  trip_id uuid not null, day_number integer not null check (day_number between 1 and 14),
  date date, title text,
  foreign key (itinerary_id, trip_id) references public.itineraries(id, trip_id) on delete cascade,
  unique(itinerary_id, day_number), unique(id, trip_id)
);
create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(), itinerary_day_id uuid not null,
  trip_id uuid not null, trip_location_id uuid not null,
  position integer not null check (position > 0), start_time time not null,
  duration integer not null check (duration between 1 and 540),
  incoming_travel_minutes integer check (incoming_travel_minutes >= 0),
  incoming_mode text check (incoming_mode in ('walking','public_transit','driving')),
  travel_data_source text, travel_data_status text not null default 'unknown'
    check (travel_data_status in ('unknown','approximate','provider')),
  foreign key(itinerary_day_id, trip_id) references public.itinerary_days(id, trip_id) on delete cascade,
  foreign key(trip_location_id, trip_id) references public.trip_locations(id, trip_id) on delete cascade,
  unique(itinerary_day_id, position), unique(trip_id, trip_location_id),
  check (travel_data_status <> 'unknown' or incoming_travel_minutes is null)
);
-- Persist selected-but-unscheduled places separately, including manual removals.
create table public.itinerary_unscheduled (
  itinerary_id uuid not null, trip_id uuid not null, trip_location_id uuid not null,
  reason text not null check (length(btrim(reason)) > 0),
  foreign key(itinerary_id, trip_id) references public.itineraries(id, trip_id) on delete cascade,
  foreign key(trip_location_id, trip_id) references public.trip_locations(id, trip_id) on delete cascade,
  primary key(itinerary_id, trip_location_id)
);

create index trips_owner_idx on public.trips(owner_id);
create index members_user_idx on public.trip_members(user_id);
create index invitations_invitee_idx on public.trip_invitations(invitee_id, status);
create index invitations_rate_idx on public.trip_invitations(inviter_id, created_at);
create index trip_locations_trip_idx on public.trip_locations(trip_id);
create index locations_city_idx on public.locations(city_id);

-- Helpers derive identity from the session, never from a caller-supplied user ID.
create function private.owns_trip(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.trips where id = target and owner_id = (select auth.uid()));
$$;
create function private.can_access_trip(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.trips t where t.id = target and
    (t.owner_id = (select auth.uid()) or exists(select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = (select auth.uid()))));
$$;
revoke all on function private.owns_trip(uuid), private.can_access_trip(uuid) from public, anon, authenticated;
grant execute on function private.owns_trip(uuid), private.can_access_trip(uuid) to authenticated;

-- Enable RLS and revoke inherited/default grants even if dashboard defaults differ.
do $$ declare tbl text; begin
  foreach tbl in array array['profiles','countries','cities','categories','locations','location_provider_refs','blog_sources','location_sources','wishlist_items','trips','trip_members','trip_invitations','trip_locations','itineraries','itinerary_days','itinerary_items','itinerary_unscheduled'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on public.%I from public, anon, authenticated', tbl);
    execute format('grant select on public.%I to authenticated', tbl);
  end loop;
end $$;
grant usage on schema public to authenticated;
create policy profiles_self_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant update(username) on public.profiles to authenticated;
do $$ declare tbl text; begin
  foreach tbl in array array['countries','cities','categories','locations','location_provider_refs','blog_sources','location_sources'] loop
    execute format('create policy catalog_read on public.%I for select to authenticated using (true)', tbl);
  end loop;
end $$;
create policy wishlist_private on public.wishlist_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert(user_id, location_id, private_note), update(private_note), delete on public.wishlist_items to authenticated;
create policy trips_read on public.trips for select to authenticated using (private.can_access_trip(id));
create policy trips_create on public.trips for insert to authenticated with check (owner_id = (select auth.uid()));
create policy trips_edit on public.trips for update to authenticated using (private.can_access_trip(id)) with check (private.can_access_trip(id));
create policy trips_delete on public.trips for delete to authenticated using (private.owns_trip(id));
grant insert(owner_id,city_id,title,start_date,end_date,day_count,pace,enabled_modes,daily_start,daily_end,starting_location_id) on public.trips to authenticated;
grant update(title,start_date,end_date,day_count,pace,enabled_modes,daily_start,daily_end,starting_location_id), delete on public.trips to authenticated;
create policy members_read on public.trip_members for select to authenticated using (private.can_access_trip(trip_id));
create policy members_remove on public.trip_members for delete to authenticated using (private.owns_trip(trip_id) or user_id = (select auth.uid()));
grant delete on public.trip_members to authenticated;
create policy invitations_read on public.trip_invitations for select to authenticated using (invitee_id = (select auth.uid()) or private.owns_trip(trip_id));
create policy selections_read on public.trip_locations for select to authenticated using (private.can_access_trip(trip_id));
create policy selections_add on public.trip_locations for insert to authenticated with check (private.can_access_trip(trip_id) and added_by = (select auth.uid()));
create policy selections_edit on public.trip_locations for update to authenticated using (private.can_access_trip(trip_id)) with check (private.can_access_trip(trip_id));
create policy selections_remove on public.trip_locations for delete to authenticated using (private.can_access_trip(trip_id));
grant insert(trip_id,location_id,added_by,visit_duration,shared_notes), update(visit_duration,shared_notes), delete on public.trip_locations to authenticated;
do $$ declare tbl text; begin
  foreach tbl in array array['itineraries','itinerary_days','itinerary_items','itinerary_unscheduled'] loop
    execute format('create policy schedule_read on public.%I for select to authenticated using (private.can_access_trip(trip_id))', tbl);
  end loop;
end $$;
-- Schedule writes intentionally remain closed until the validated, transactional
-- save API with revision checking is implemented. No direct client bypass.

create function private.touch_profile() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function private.touch_profile() from public, anon, authenticated;
create trigger profile_updated before update on public.profiles for each row execute function private.touch_profile();

create function private.trip_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  update public.itineraries set needs_review = true where trip_id = new.id;
  return new;
end $$;
revoke all on function private.trip_changed() from public, anon, authenticated;
create trigger trip_updated before update on public.trips for each row execute function private.trip_changed();
create function private.selection_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.trips set updated_at = now() where id = coalesce(new.trip_id, old.trip_id);
  return null;
end $$;
revoke all on function private.selection_changed() from public, anon, authenticated;
create trigger selection_updated after insert or update or delete on public.trip_locations for each row execute function private.selection_changed();
create function private.check_selection_city() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.trips t join public.locations l on l.city_id = t.city_id where t.id = new.trip_id and l.id = new.location_id) then
    raise exception 'The place must belong to the trip city';
  end if;
  return new;
end $$;
revoke all on function private.check_selection_city() from public, anon, authenticated;
create trigger selection_city before insert or update on public.trip_locations for each row execute function private.check_selection_city();

commit;
