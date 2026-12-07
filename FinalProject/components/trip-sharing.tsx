'use client';
import { useEffect, useState } from 'react';
import { sharingRpc, type TripSharing, type Invitation } from '../lib/sharing';
import type { Trip } from '../lib/planner';

export function InvitationInbox({ invitations, refresh }: { invitations: Invitation[]; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  return <section className="panel"><div className="section-title"><h2>Trip invitations</h2><button disabled={busy} onClick={async () => { setBusy(true); try { await refresh(); setError(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>Refresh trips</button></div>
    {!invitations.length && <p className="muted">No pending invitations.</p>}
    {invitations.map(i => <div key={i.id}><p><strong>{i.title}</strong> · Invited by {i.inviter}</p>{[true, false].map(accept => <button key={String(accept)} disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await sharingRpc('respond_to_invitation', { invitation_id: i.id, accept }); await refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{accept ? 'Accept' : 'Decline'}</button>)}</div>)}{error && <p role="alert">{error}</p>}
  </section>;
}
export default function TripSharingPanel({ trip, refresh }: { trip: Trip; refresh: () => Promise<void> }) {
  const [state, setState] = useState<TripSharing | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
  async function load() { setState(await sharingRpc<TripSharing>('get_trip_sharing', { target_trip: trip.id })); }
  useEffect(() => { let live = true; void sharingRpc<TripSharing>('get_trip_sharing', { target_trip: trip.id }).then(v => { if (live) setState(v); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [trip.id]);
  async function action(name: string, args: Record<string, unknown>) {
    setBusy(true); setError(''); setNotice('');
    try { await sharingRpc(name, args); if (name !== 'remove_trip_member' || !trip.access) await load(); await refresh(); setNotice('Sharing updated.'); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }
  return <section className="sharing-panel"><h3>Travel together</h3><p>Members can edit trip settings, places, visit lengths, and budgets. Wishlists stay private.</p>
    {state && <><p>Owner: <strong>{state.owner.username}</strong></p>{state.members.map(m => <p key={m.id}>{m.username} · Editor {!trip.access && <button disabled={busy} onClick={() => void action('remove_trip_member', { target_trip: trip.id, target_user: m.id })}>Remove {m.username}</button>}</p>)}
      {trip.access ? <button disabled={busy} onClick={async () => { const db = (await import('../lib/supabase')).getSupabase()!; const { data } = await db.auth.getUser(); if (data.user && confirm('Leave this shared trip?')) await action('remove_trip_member', { target_trip: trip.id, target_user: data.user.id }); }}>Leave trip</button> : <><form onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const username = String(new FormData(form).get('invitee')).trim(); if (await action('invite_to_trip', { target_trip: trip.id, target_username: username })) form.reset(); }}><label>Invite by username<input name="invitee" minLength={3} maxLength={30} pattern="[A-Za-z0-9_]{3,30}" required /></label><button disabled={busy}>Send invitation</button></form>{state.pending.map(i => <p key={i.id}>{i.username} · Pending <button disabled={busy} onClick={() => void action('revoke_trip_invitation', { invitation_id: i.id })}>Revoke</button></p>)}</>}
    </>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}
