begin;
-- Optional user-selected article links. No article text or provider titles copied.
alter table public.google_trip_stops add column source_url text
  check (source_url is null or (length(source_url) between 1 and 2048 and source_url ~ '^https?://[^[:space:]/@?#]+[^[:space:]]*$'));
alter table public.google_wishlist_items add column source_url text
  check (source_url is null or (length(source_url) between 1 and 2048 and source_url ~ '^https?://[^[:space:]/@?#]+[^[:space:]]*$'));
grant update(source_url) on public.google_trip_stops to authenticated;
-- Existing member policies apply to trip links; wishlist links remain private.
commit;
