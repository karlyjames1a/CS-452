begin;

-- Exact-username lookup only. No broad profile enumeration is exposed.
-- Serialize invitation attempts per caller, and cap requests including failed lookups.
create table private.invitation_attempts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  window_start timestamptz not null, attempts integer not null
);
alter table private.invitation_attempts enable row level security;
-- No client policies: only the trusted invitation function accesses this table.
revoke all on private.invitation_attempts from public, anon, authenticated;

create function public.invite_to_trip(target_trip uuid, target_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); target_user uuid; trip_owner uuid; attempt_count integer; invitation uuid;
begin
  if caller is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into private.invitation_attempts(user_id, window_start, attempts)
    values (caller, clock_timestamp(), 1)
  on conflict (user_id) do update set
    attempts = case when invitation_attempts.window_start < clock_timestamp() - interval '1 minute' then 1 else invitation_attempts.attempts + 1 end,
    window_start = case when invitation_attempts.window_start < clock_timestamp() - interval '1 minute' then clock_timestamp() else invitation_attempts.window_start end
  returning attempts into attempt_count;
  -- Return, rather than raise, so unsuccessful attempts still count.
  if attempt_count > 10 then return jsonb_build_object('error', 'Too many invitations. Try again in a minute.'); end if;
  select owner_id into trip_owner from public.trips where id = target_trip for update;
  if trip_owner is distinct from caller then return jsonb_build_object('error', 'Only the trip owner can invite editors.'); end if;
  select id into target_user from public.profiles where username_normalized = lower(target_username);
  if target_user is null then return jsonb_build_object('error', 'No account with that username.'); end if;
  if target_user = caller or exists(select 1 from public.trip_members where trip_id = target_trip and user_id = target_user) then
    return jsonb_build_object('error', 'That account already has access.');
  end if;
  if exists(select 1 from public.trip_invitations where trip_id = target_trip and invitee_id = target_user and status = 'pending') then
    return jsonb_build_object('error', 'An invitation is already pending.');
  end if;
  insert into public.trip_invitations(trip_id, inviter_id, invitee_id)
    values(target_trip, caller, target_user) returning id into invitation;
  return jsonb_build_object('id', invitation);
end $$;

create function public.respond_to_invitation(invitation_id uuid, accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare invited public.trip_invitations; current_owner uuid; target_trip uuid;
begin
  if auth.uid() is null or accept is null then raise exception 'Invalid invitation response' using errcode = '42501'; end if;
  select trip_id into target_trip from public.trip_invitations where id = invitation_id and invitee_id = auth.uid();
  -- Lock the trip first, using the same order as invitation creation.
  select owner_id into current_owner from public.trips where id = target_trip for update;
  select * into invited from public.trip_invitations where id = invitation_id for update;
  if invited.id is null or invited.invitee_id <> auth.uid() or invited.status <> 'pending' or invited.inviter_id <> current_owner then
    raise exception 'Invitation is unavailable' using errcode = '42501';
  end if;
  if accept then
    insert into public.trip_members(trip_id, user_id) values(invited.trip_id, invited.invitee_id) on conflict do nothing;
  end if;
  update public.trip_invitations set status = case when accept then 'accepted' else 'declined' end, responded_at = now() where id = invitation_id;
end $$;

create function public.revoke_trip_invitation(invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target_trip uuid; current_owner uuid;
begin
  select trip_id into target_trip from public.trip_invitations where id = invitation_id;
  select owner_id into current_owner from public.trips where id = target_trip for update;
  if auth.uid() is null or current_owner is distinct from auth.uid() then raise exception 'Only the owner can revoke invitations' using errcode = '42501'; end if;
  update public.trip_invitations set status = 'revoked', responded_at = now() where id = invitation_id and status = 'pending';
  if not found then raise exception 'Invitation is unavailable'; end if;
end $$;

revoke all on function public.invite_to_trip(uuid,text), public.respond_to_invitation(uuid,boolean), public.revoke_trip_invitation(uuid) from public, anon, authenticated;
grant execute on function public.invite_to_trip(uuid,text), public.respond_to_invitation(uuid,boolean), public.revoke_trip_invitation(uuid) to authenticated;

commit;
