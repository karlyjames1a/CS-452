'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import type { Trip } from '../lib/planner';
import { planTripPlaces, type ItineraryPlace } from '../lib/saved-place-itinerary';
import { routeKey, routeLegs, type RouteTimes, type TravelMode } from '../lib/route-times';

export function useRouteTravel(trip: Trip, places: ItineraryPlace[]) {
  const [mode, setMode] = useState<TravelMode>('TRANSIT');
  const [result, setResult] = useState<{ key: string; times: RouteTimes }>({ key: '', times: {} });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const plan = planTripPlaces(trip, places);
  const key = JSON.stringify([trip.id, trip.start, trip.days, trip.pace, trip.dayPaces, mode, plan.scheduled.map(p => [p.originalId, p.place_id, p.day, p.duration])]);
  const currentKey = useRef(key); currentKey.current = key;
  useEffect(() => { controller.current?.abort(); controller.current = null; setBusy(false); setError(''); }, [key]);
  useEffect(() => () => controller.current?.abort(), []);
  const times = result.key === key ? result.times : {};
  const legs = routeLegs(plan.scheduled);
  async function calculate() {
    if (controller.current) return;
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError('');
    const next: RouteTimes = {};
    try {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) throw new Error('Sign in to calculate travel times.');
      for (const leg of legs) {
        if (request.signal.aborted || currentKey.current !== key) return;
        const pair = routeKey(leg.from.place_id, leg.to.place_id);
        if (next[pair] !== undefined) continue;
        const response = await fetch('/api/routes', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ tripId: trip.id, from: leg.from.originalId, to: leg.to.originalId, mode }), cache: 'no-store', signal: request.signal });
        const body = await response.json();
        if (request.signal.aborted || currentKey.current !== key) return;
        if (!response.ok) {
          setError(body.error ?? 'Some routes are unavailable; those legs use 20 minutes.');
          if (response.status !== 422) break;
          continue;
        }
        if (Number.isInteger(body.minutes) && body.minutes >= 0) next[pair] = body.minutes;
        setResult({ key, times: { ...next } });
      }
      if (!request.signal.aborted && currentKey.current === key) setResult({ key, times: next });
    } catch (e) { if (!request.signal.aborted && currentKey.current === key) setError((e as Error).message); }
    finally { if (controller.current === request) { controller.current = null; setBusy(false); } }
  }
  return { mode, setMode, times, busy, error, calculate, legs, count: legs.length };
}
export default function RouteTravel({ travel, places }: { travel: ReturnType<typeof useRouteTravel>; places: ItineraryPlace[] }) {
  const labels = new Map(places.map(p => [p.id, p.label]));
  const hasResults = Object.keys(travel.times).length > 0;
  return <section className="day" aria-label="Travel times">
    <h4>Travel times</h4>
    <label>Travel mode<select value={travel.mode} disabled={travel.busy} onChange={e => travel.setMode(e.target.value as TravelMode)}><option value="TRANSIT">Public transit</option><option value="WALK">Walking</option><option value="DRIVE">Driving</option></select></label>
    <button disabled={travel.busy || !travel.count} onClick={() => void travel.calculate()}>{travel.busy ? 'Calculating travel times…' : 'Calculate travel times'}</button>
    {hasResults && <>
      <p role="status">Google travel estimates loaded for {Object.keys(travel.times).length} routes.</p>
      <ul aria-label="Travel time estimates">{travel.legs.map(leg => {
        const minutes = travel.times[routeKey(leg.from.place_id, leg.to.place_id)];
        return <li key={`${leg.from.day}:${leg.from.originalId}:${leg.to.originalId}`}>
          <strong>{labels.get(leg.from.originalId) ?? leg.from.label} → {labels.get(leg.to.originalId) ?? leg.to.label}</strong>
          <p>Day {leg.from.day} · {minutes ?? 20} min · {minutes !== undefined ? 'Google estimate' : 'Fallback estimate'} · {travel.mode === 'WALK' ? 'Walking' : travel.mode === 'DRIVE' ? 'Driving' : 'Public transit'}</p>
        </li>;
      })}</ul>
      <p className="muted">These are travel times only. Your pace buffer is added separately.</p>
    </>}
    <p className="muted">Google estimates update the visit times below, keeping your days and order. Unavailable routes use a labeled 20-minute fallback. Your pace buffer is added separately. Transit reflects the time you check, not a future departure; driving excludes live traffic. Coverage varies in Korea.</p>
    <p className="muted">Estimates stay in memory for this view. Today and calendar subscriptions keep the basic allowances. Each leg checked uses one Routes API request; browsing makes none.</p>
    {travel.error && <p role="alert">{travel.error} Unchecked routes use the fallback.</p>}
    {!travel.count && <p className="muted">Schedule at least two places on the same day to calculate travel.</p>}
    <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Terms</a></p>
  </section>;
}
