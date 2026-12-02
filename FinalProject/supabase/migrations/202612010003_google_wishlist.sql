begin;
-- Persist only place IDs and independently written user labels.
create table public.google_wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  place_id text not null check (place_id ~ '^[A-Za-z0-9_-]{1,255}$'),
  label text not null check (length(btrim(label)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique(user_id, place_id)
);
alter table public.google_wishlist_items enable row level security;
revoke all on public.google_wishlist_items from public, anon, authenticated;
grant select, insert, delete on public.google_wishlist_items to authenticated;
create policy google_wishlist_owner on public.google_wishlist_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
commit;
