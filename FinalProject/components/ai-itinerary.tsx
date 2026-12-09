'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { planTripPlaces, stopLayout, type ItineraryPlace } from '../lib/saved-place-itinerary';
import { type Trip } from '../lib/planner';
import { validateAIPlacements, type AIProposal } from '../lib/ai-itinerary';

export default function AIItinerary({ trip, places, labels, disabled, onApply, onPreviewChange }: {
  trip: Trip; places: ItineraryPlace[]; labels: ItineraryPlace[]; disabled: boolean;
  onApply: (proposal: AIProposal) => Promise<boolean>;
  onPreviewChange: (visible: boolean) => void;
}) {
  const [preferences, setPreferences] = useState('');
  const [proposal, setProposal] = useState<AIProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const key = JSON.stringify([trip.id, trip.title, trip.days, trip.pace, trip.dayPaces, places]);
  const latest = useRef(key); latest.current = key;
  useEffect(() => { onPreviewChange(proposal !== null); return () => onPreviewChange(false); }, [proposal, onPreviewChange]);
  useEffect(() => { controller.current?.abort(); controller.current = null; setBusy(false); setProposal(null); setError(''); }, [key]);
  useEffect(() => () => controller.current?.abort(), []);
  async function generate() {
    if (controller.current || disabled) return;
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(''); setProposal(null);
    try {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) throw new Error('Sign in to create an AI itinerary.');
      const response = await fetch('/api/itinerary', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ tripId: trip.id, preferences, groupNearby: true }), cache: 'no-store', signal: request.signal });
      const body = await response.json();
      if (request.signal.aborted || latest.current !== key) return;
      if (!response.ok) throw new Error(body.error ?? 'AI planning could not finish.');
      if (JSON.stringify(body.layout) !== JSON.stringify(stopLayout(places)) || body.days !== trip.days || body.pace !== trip.pace
        || JSON.stringify(Object.entries(body.dayPaces ?? {}).sort()) !== JSON.stringify(Object.entries(trip.dayPaces ?? {}).sort())) throw new Error('Trip details changed. Refresh trips before generating a new AI preview.');
      setProposal({ ...body, placements: validateAIPlacements(body.placements, trip, places) });
    } catch (e) { if (!request.signal.aborted && latest.current === key) setError((e as Error).message); }
    finally { if (controller.current === request) { controller.current = null; setBusy(false); } }
  }
  const preview = proposal ? planTripPlaces(trip, labels.map(p => ({ ...p, ...proposal.placements.find(s => s.id === p.id) }))) : null;
  return <section className="day" aria-label="AI itinerary planner" aria-busy={busy}>
    <h3>Plan with AI</h3>
    <p className="muted">Arrange your saved stops around categories, visit lengths, and each day’s pace. Review the suggestion before replacing your current days and order.</p>
    <label>Planning preferences (optional)<textarea value={preferences} maxLength={500} disabled={busy || disabled} placeholder="For example: spread food stops throughout the day and leave the last day lighter." onChange={e => { setPreferences(e.target.value); setProposal(null); }} /></label>
    <p className="muted">Nearby grouping is automatic for trips with 2–20 stops. It checks Google locations and prioritizes shorter distances while keeping daily stop counts and pace limits. This can change the AI’s preferred order. Each checked location uses a Google Places lookup; existing usage limits apply. Coordinates stay in memory and are not sent to Gemini.</p>
    <p className="muted">Your trip title, preferences, user-written activity names, categories, and durations are sent to Gemini. Google titles, descriptions, and blog content are not sent. Generation limits apply. Google may use free-tier inputs to improve its products; paid-tier usage may incur charges.</p>
    <button disabled={busy || disabled || !places.length || places.length > 60} onClick={() => void generate()}>{busy ? 'Creating AI preview…' : 'Create AI itinerary preview'}</button>
    {places.length > 60 && <p className="muted">AI planning supports up to 60 saved stops per trip.</p>}
    {error && <p role="alert">{error}</p>}
    {proposal && preview && <div aria-label="AI itinerary suggestion">
      {proposal.adjustment && <p role="status">{proposal.adjustment}</p>}
      {proposal.proximity && <p role="status">{proposal.proximity.message}</p>}
      {proposal.proximity?.applied && <p className="muted">Location information: Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>}
      <p className="muted">This suggestion uses basic travel allowances. Check actual routes and opening hours before traveling. Applying it replaces your current manual days and order, including stops previously kept in Needs more time.</p>
      {Array.from({ length: trip.days }, (_, i) => <section key={i}><h4>Day {i + 1}</h4><ol>{preview.scheduled.filter(p => p.day === i + 1).map(p => <li key={p.id}>{p.label} · {p.duration} min</li>)}</ol>{!preview.scheduled.some(p => p.day === i + 1) && <p className="muted">An open day to explore.</p>}</section>)}
      {!!preview.unscheduled.length && <><h4>Needs more time</h4><ul>{preview.unscheduled.map(p => <li key={p.id}>{p.label}</li>)}</ul></>}
      <button className="primary" disabled={busy || disabled} onClick={async () => { if (await onApply(proposal)) setProposal(null); }}>Apply AI plan</button>
      <button disabled={busy || disabled} onClick={() => setProposal(null)}>Discard suggestion</button>
    </div>}
  </section>;
}
