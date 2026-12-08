'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
export default function CalendarSubscription({ tripId, canCreate }: { tripId: string; canCreate: boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    void getSupabase()?.rpc('calendar_subscription_enabled', { target_trip: tripId }).then(({ data, error }) => {
      if (live) { if (error) setError('Calendar subscriptions need migration 202612070001_calendar_subscriptions.sql. Apply it in Supabase, then reload.'); else setEnabled(data === true); }
    });
    return () => { live = false; };
  }, [tripId]);
  async function manage(next: boolean) {
    if (busy) return;
    if (enabled && !window.confirm(next ? 'Replace this calendar link? The old link will stop updating. Remove the old calendar subscription, then add the new link.' : 'Disable this calendar link? Calendars using it will stop receiving updates.')) return;
    const db = getSupabase(); if (!db) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error } = await db.rpc('manage_calendar_subscription', { target_trip: tripId, enabled: next });
      if (error || (next && (typeof data !== 'string' || !/^[0-9a-f]{64}$/.test(data)))) throw new Error('Could not change the calendar link. Please try again.');
      setEnabled(next); setLink(next ? `${window.location.origin}/api/calendar/${data}.ics` : '');
      setNotice(next ? 'Calendar link created. Add it once in your calendar using the instructions below.' : 'Calendar link disabled. Previously downloaded events may remain in your calendar.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="calendar-subscription" aria-label="Calendar subscription"><h3>Subscribe to this trip</h3><p>Keep a separate calendar updated with your trip. Updates flow from this app to your calendar and may take hours to appear.</p><p className="muted">Anyone with this private link can read the trip title, stops, times, and costs. Only the trip owner can manage it. Saved stop labels are used; automatic place titles may appear as “Saved place,” with a Google Maps link.</p>
    {enabled !== null && <p>{enabled ? 'A calendar link is active.' : 'No active calendar link.'}</p>}
    <div className="chips"><button type="button" disabled={busy || enabled === null || !canCreate} onClick={() => void manage(true)}>{enabled ? 'Generate new calendar link' : 'Create calendar link'}</button>{enabled && <button type="button" disabled={busy} onClick={() => void manage(false)}>Disable calendar link</button>}</div>
    {!canCreate && <p className="muted">Set a valid start date and schedule a stop before creating a link.</p>}
    {link && <><label>Private calendar subscription URL<input value={link} readOnly onFocus={event => event.target.select()} /></label><button type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(link); setNotice('Calendar link copied.'); }
      catch { setNotice('Select and copy the calendar URL above.'); }
    }}>Copy calendar link</button></>}
    {enabled && !link && <p className="muted">For privacy, an existing link cannot be displayed again. Generate a new one if you no longer have it; this disables the old link.</p>}
    <details><summary>Add it to Google Calendar or Outlook</summary><p>Google Calendar on a computer: next to Other calendars, select + → From URL, paste the private link, then select Add calendar.</p><p>Outlook on the web: Add calendar → Subscribe from web, paste the link, name the calendar, then import it.</p><p>Use the subscription URL rather than importing a downloaded file. Changes made in Google or Outlook do not update this app. Unscheduled stops are omitted. Visit times follow Korea time.</p></details>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}
