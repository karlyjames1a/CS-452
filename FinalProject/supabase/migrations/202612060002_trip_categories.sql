begin;
insert into public.categories(slug,name_en) values ('other','Other') on conflict(slug) do nothing;
alter table public.google_trip_stops
  add column category_id uuid references public.categories(id),
  add column use_place_title boolean not null default false;
-- Existing user-written labels stay intact; new automatic titles are resolved
-- live by place ID and are never copied into the label column.
update public.google_trip_stops set category_id=(select id from public.categories where slug='other');
alter table public.google_trip_stops alter column category_id set not null;
create function private.default_trip_category() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.category_id is null then
    select id into new.category_id from public.categories where slug='other';
  end if;
  return new;
end $$;
create trigger default_google_trip_category before insert on public.google_trip_stops
  for each row execute function private.default_trip_category();
grant update(category_id) on public.google_trip_stops to authenticated;
commit;
