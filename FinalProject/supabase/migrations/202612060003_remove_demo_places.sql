begin;
-- Remove only catalog places explicitly marked as demonstration data.
-- Trip identities and Google trip/wishlist items are preserved.
update public.trips set starting_location_id=null
  where starting_location_id in (select id from public.locations where is_demo);
delete from public.wishlist_items
  where location_id in (select id from public.locations where is_demo);
delete from public.trip_locations
  where location_id in (select id from public.locations where is_demo);
-- Strip retired sample selections from stored input snapshots as well.
update public.itineraries i set input_snapshot=jsonb_set(i.input_snapshot,'{selected}',
  coalesce((select jsonb_agg(value) from jsonb_array_elements(i.input_snapshot->'selected') x(value)
    where not exists(select 1 from public.locations l where l.is_demo and l.id::text=(x.value#>>'{}'))), '[]'::jsonb))
  where jsonb_typeof(i.input_snapshot->'selected')='array';
delete from public.locations where is_demo;
commit;
