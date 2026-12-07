begin;
-- Calendar-month reservations serialize across all Vercel instances.
create table private.blog_translation_usage (
  month date primary key,
  characters integer not null check (characters between 0 and 450000)
);
alter table private.blog_translation_usage enable row level security;
revoke all on private.blog_translation_usage from public, anon, authenticated;
create function public.claim_blog_translation(character_count integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare reserved integer;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if character_count is null or character_count not between 1 and 100 then return false; end if;
  insert into private.blog_translation_usage(month,characters)
    values(date_trunc('month',now() at time zone 'UTC')::date,character_count)
    on conflict(month) do update set characters=blog_translation_usage.characters+excluded.characters
      where blog_translation_usage.characters+excluded.characters<=450000
    returning characters into reserved;
  return reserved is not null;
end $$;
revoke all on function public.claim_blog_translation(integer) from public,anon,authenticated;
grant execute on function public.claim_blog_translation(integer) to authenticated;
commit;
