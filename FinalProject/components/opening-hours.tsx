'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { checkVisit, type PlaceHours } from '../lib/opening-hours';
export default function OpeningHours({ visits }: { visits: { id: string; label: string; date: string; start: number; duration: number }[] }) {
  const [hours, setHours] = useState<Record<string, PlaceHours>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const checkedVisits = visits.filter(visit => Object.hasOwn(hours, visit.id));
  useEffect(() => () => controller.current?.abort(), []);
  async function check() {
    if (controller.current) return;
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError('');
    try {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) throw new Error('Sign in again to check hours.');
      for (const id of [...new Set(visits.map(v => v.id))]) {
        const response = await fetch(`/api/places?${new URLSearchParams({ id, hoursOnly: '1' })}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: request.signal });
        const body = await response.json();
        if (!response.ok || !body.hours) throw new Error(body.error ?? 'Opening hours could not load.');
        if (request.signal.aborted) return;
        setHours(old => ({ ...old, [id]: body.hours }));
      }
    } catch (e) { if (!request.signal.aborted) setError((e as Error).message); }
    finally { if (!request.signal.aborted) { controller.current = null; setBusy(false); } }
  }
  return <section aria-label="Opening hours checks" className="day">
    <h4>Opening hours</h4>
    <p className="muted">Check your scheduled visits against Google’s hours in Korean local time. Checks show warnings and keep your chosen days and order. Confirm hours before traveling.</p>
    <button disabled={busy || !visits.length || visits.some(v => !v.date)} onClick={() => void check()}>{busy ? 'Checking hours…' : Object.keys(hours).length ? 'Refresh opening hours' : 'Check opening hours'}</button>
    {!visits.length ? <p className="muted">Schedule a place to check its hours.</p> : visits.some(v => !v.date) && <p className="muted">Set your trip start date first.</p>}
    {error && <p role="alert">{error} Checks already loaded are shown below.</p>}
    {checkedVisits.length > 0 && <ul className="hours-checks">{checkedVisits.map((visit, i) => {
      const result = checkVisit(hours[visit.id], visit.date, visit.start, visit.duration);
      return <li key={`${visit.id}-${i}`}><strong>{visit.label}</strong> · {visit.date || 'Date not set'}<p className={result.status === 'warning' ? 'notice' : 'muted'}>{result.status === 'warning' ? '⚠ ' : ''}{result.text}</p></li>;
    })}</ul>}
    {Object.entries(hours).map(([id, h]) => <div key={id}>{h.attributions?.map((a, i) => <p key={i} className="muted">{a.providerUri && /^https?:\/\//.test(a.providerUri) ? <a href={a.providerUri} target="_blank" rel="noopener noreferrer">{a.provider ?? 'Data provider'}</a> : a.provider}</p>)}</div>)}
    <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Terms</a>. Each place checked uses a Places API request; opening hours use Enterprise pricing.</p>
  </section>;
}
