'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { clock, dateFor, paceConfig, type Schedule, type Trip } from '../lib/planner';
import { combinedItineraryPlaces, planTripPlaces, sampleSchedule, type ItineraryPlace } from '../lib/saved-place-itinerary';
export default function SavedPlaceItinerary({ trip, onSave, onRemoveSample }: {
  trip: Trip;
  onSave: (schedule: Schedule) => Promise<boolean>;
  onRemoveSample: (id: string) => void;
}) {
  const [googlePlaces, setGooglePlaces] = useState<ItineraryPlace[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    let live = true;
    setGooglePlaces(null); setError(false);
    const db = getSupabase();
    if (!db) { setGooglePlaces([]); return; }
    void db.from('google_trip_stops').select('id,label').eq('trip_id', trip.id).order('created_at').order('id').then(({ data, error }) => {
      if (live) { if (error) setError(true); else setGooglePlaces(data ?? []); }
    });
    return () => { live = false; };
  }, [trip.id, retry]);
  const selectionKey = JSON.stringify(trip.selected);
  useEffect(() => { setPreview(false); }, [trip.days, trip.pace, trip.start, selectionKey]);
  if (error) return <p role="alert">Saved places could not load. <button onClick={() => setRetry(n => n + 1)}>Retry itinerary</button></p>;
  if (!googlePlaces) return <p role="status">Loading your itinerary…</p>;
  const selected = combinedItineraryPlaces(trip, googlePlaces);
  const plan = planTripPlaces(trip, googlePlaces, !preview);
  const projection = sampleSchedule(plan);
  return <section aria-label="Your place itinerary">
    <h3>Selected places <span className="count">{selected.length}</span></h3>
    {!selected.length && <p className="muted">Add places from Discover or Wishlist to start planning.</p>}
    <ul className="selected-list">{selected.map(place => <li key={place.id}><span>{place.label}</span>{place.source === 'sample' && <button aria-label={`Remove ${place.label}`} onClick={() => onRemoveSample(place.originalId)}>×</button>}</li>)}</ul>
    <button className="primary" disabled={!selected.length} onClick={() => setPreview(true)}>Create itinerary preview ↗</button>
    {(selected.length > 0 || trip.schedule) && <div className="schedule"><div className="section-title"><h3>{preview ? 'Itinerary preview' : trip.schedule ? 'Saved itinerary' : 'Your itinerary'}</h3>{preview && <button className="primary" onClick={async () => { if (await onSave(projection)) setPreview(false); }}>Save itinerary</button>}</div>
      <p className="muted">Days are assigned automatically from your saved places, trip length, and pace. Google visits assume 90 minutes. Travel uses a fixed 20-minute allowance plus a pace buffer. Check actual routes and opening hours before traveling.</p>
      {trip.schedule?.review && !preview && <p className="notice">Your planning inputs changed. Review this itinerary or generate a new preview.</p>}
      {Array.from({ length: trip.days }, (_, index) => {
        let time = 540;
        const stops = plan.scheduled.filter(p => p.day === index + 1);
        return <section className="day" key={index}><h4>Day {index + 1} {trip.start && <span>{dateFor(trip.start, index)}</span>}</h4>{!stops.length && <p className="muted">An open day to explore.</p>}{stops.map((place, position) => {
          if (position) time += 20 + paceConfig[trip.pace].buffer;
          const start = time; time += place.duration;
          return <div className="stop" key={place.id}><time>{clock(start)}</time><div><strong>{place.label}</strong><small>{place.duration} min visit · {clock(time)} finish{position > 0 && ' · ~20 min travel (estimate)'}</small></div>{!preview && trip.schedule && place.source === 'sample' && <button aria-label="Remove from schedule" onClick={() => void onSave({ ...projection, stops: projection.stops.filter(s => s.placeId !== place.originalId), unscheduled: [...projection.unscheduled, { placeId: place.originalId, reason: 'Removed from schedule.' }] })}>×</button>}</div>;
        })}</section>;
      })}
      {plan.unscheduled.length > 0 && <section className="day"><h4>Needs more time</h4>{plan.unscheduled.map(place => <p key={place.id}><strong>{place.label}</strong> · {place.reason}</p>)}</section>}
    </div>}
  </section>;
}
