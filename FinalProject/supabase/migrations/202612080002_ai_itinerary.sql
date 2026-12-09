begin;
-- Reservations count attempts, including provider errors; no prompts or API
-- responses are stored. Lock user buckets before shared global buckets.
create table private.ai_itinerary_usage (
  bucket text primary key,
  attempts integer not null check (attempts >= 0)
);
alter table private.ai_itinerary_usage enable row level security;
revoke all on private.ai_itinerary_usage from public,anon,authenticated;
create function public.claim_ai_itinerary() returns boolean
language plpgsql security definer set search_path='' as $$
declare bucket_name text; cap integer; reserved integer;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  for bucket_name,cap in select * from (values
    ('user-minute:'||auth.uid()::text||':'||to_char(now() at time zone 'UTC','YYYY-MM-DD-HH24-MI'),1),
    ('user-day:'||auth.uid()::text||':'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),3),
    ('day:'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),20),
    ('month:'||to_char(now() at time zone 'UTC','YYYY-MM'),100)
  ) limits(bucket,max_calls) loop
    reserved:=null;
    insert into private.ai_itinerary_usage values(bucket_name,1)
    on conflict(bucket) do update set attempts=ai_itinerary_usage.attempts+1 where ai_itinerary_usage.attempts<cap
    returning attempts into reserved;
    if reserved is null then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.claim_ai_itinerary() from public,anon,authenticated;
grant execute on function public.claim_ai_itinerary() to authenticated;
commit;
