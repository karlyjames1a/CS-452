'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { dateFor, type Trip } from '../lib/planner';
import { assignPlaceDays, type ItineraryPlace } from '../lib/saved-place-itinerary';
export default function SavedPlaceItinerary({ trip }: { trip: Trip }) {
  const [places, setPlaces] = useState<ItineraryPlace[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setPlaces(null); setError(false);
    const db = getSupabase();
    if (!db) { setPlaces([]); return; }
    void db.from('google_trip_stops').select('id,label').eq('trip_id', trip.id).order('created_at').order('id').then(({ data, error }) => {
      if (live) { if (error) setError(true); else setPlaces(data ?? []); }
    });
    return () => { live = false; };
  }, [trip.id, retry]);
  if (error) return <p role="alert">Saved places could not load. <button onClick={() => setRetry(n => n + 1)}>Retry itinerary</button></p>;
  if (!places) return <p role="status">Loading your itinerary…</p>;
  if (!places.length) return <section><h3>Your place itinerary</h3><p>Add Google places from Discover or Wishlist. Your itinerary will assign their days automatically.</p></section>;
  const plan = assignPlaceDays(places, trip.days, trip.pace);
  return <section aria-label="Your place itinerary" className="schedule"><h3>Your place itinerary</h3><p className="muted">Days are assigned automatically and update with your trip length, pace, and saved places. Each visit assumes 90 minutes, with a fixed 20-minute travel allowance and a pace buffer. Check opening hours and actual routes before traveling.</p>{Array.from({ length: trip.days }, (_, index) => <section className="day" key={index}><h4>Day {index + 1} {trip.start && <span>{dateFor(trip.start, index)}</span>}</h4>{plan.scheduled.filter(p => p.day === index + 1).map(p => <p key={p.id}><strong>{p.label}</strong> <small>· ~{p.duration} min visit</small></p>)}{!plan.scheduled.some(p => p.day === index + 1) && <p className="muted">An open day to explore.</p>}</section>)}{plan.unscheduled.length > 0 && <section className="day"><h4>Needs more time</h4><p>These places do not fit the current trip. Add days or choose a faster pace.</p>{plan.unscheduled.map(p => <p key={p.id}>{p.label}</p>)}</section>}</section>;
}
