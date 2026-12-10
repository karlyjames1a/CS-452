'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { planTripPlaces, stopLayout, type ItineraryPlace } from '../lib/saved-place-itinerary';
import { type Trip } from '../lib/planner';
import { aiPreviewDay, previewClock, validateAIPlacements, type AIProposal } from '../lib/ai-itinerary';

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
    <h3>Create Your Itinerary</h3>
    <p className="muted">Arrange your saved stops around categories, visit lengths, and each day’s pace. Review the suggestion before replacing your current days and order.</p>
    <label className="planning-preferences">Planning preferences (optional)<textarea rows={6} value={preferences} maxLength={500} disabled={busy || disabled} placeholder="For example: spread food stops throughout the day and leave the last day lighter." onChange={e => { setPreferences(e.target.value); setProposal(null); }} /></label>
    <button disabled={busy || disabled || !places.length || places.length > 60} onClick={() => void generate()}>{busy ? 'Creating AI preview…' : 'Create AI itinerary preview'}</button>
    {places.length > 60 && <p className="muted">AI planning supports up to 60 saved stops per trip.</p>}
    {error && <p role="alert">{error}</p>}
    {proposal && preview && <div aria-label="AI itinerary suggestion">
      {proposal.adjustment && <p role="status">{proposal.adjustment}</p>}
      {proposal.proximity && !proposal.proximity.applied && <p role="status">{proposal.proximity.message}</p>}
      {proposal.proximity?.applied && <p className="muted">Location information: Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>}
      {Array.from({ length: trip.days }, (_, i) => {
        const stops = aiPreviewDay(trip, labels.map(p => ({ ...p, ...proposal.placements.find(s => s.id === p.id) })), i + 1);
        const adjacentFood = stops.some((p, index) => index > 0 && p.category === 'Food' && stops[index - 1].category === 'Food');
        return <section key={i}><h4>Day {i + 1}</h4><ol>{stops.map(p => <li key={p.id}><strong>{previewClock(p.start)}–{previewClock(p.end)}</strong> · {p.label} · {p.duration} min</li>)}</ol>{!stops.length && <p className="muted">An open day to explore.</p>}{adjacentFood && <p className="muted">This day has more food stops than other activities can separate. Move a food stop to another day or add another activity to space them out.</p>}</section>;
      })}
      {!!preview.unscheduled.length && <><h4>Needs more time</h4><ul>{preview.unscheduled.map(p => <li key={p.id}>{p.label}</li>)}</ul></>}
      <button className="primary" disabled={busy || disabled} onClick={async () => { if (await onApply(proposal)) setProposal(null); }}>Apply AI plan</button>
      <button disabled={busy || disabled} onClick={() => setProposal(null)}>Discard suggestion</button>
    </div>}
  </section>;
}
