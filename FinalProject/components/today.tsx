'use client';
import { useEffect, useState } from 'react';
import type { Trip } from '../lib/planner';
import { clock } from '../lib/planner';
import { koreaDate, todayPlan, tripsOnDate } from '../lib/today';
import type { ItineraryPlace } from '../lib/saved-place-itinerary';
import { getSupabase } from '../lib/supabase';
import { usePlaceTitles } from '../lib/place-titles';
import { googleDirectionsLink, googlePlaceLink } from '../lib/google-places';
import { BlogSourceLink } from './blog-source';
import { costLabel, formatWon, summarizeCosts } from '../lib/trip-costs';

type SavedStop = ItineraryPlace & { trip_id: string };
export default function Today({ trips, onOpenTrip, onRefresh }: { trips: Trip[]; onOpenTrip: (id?: string) => void; onRefresh?: () => Promise<void> }) {
  const [date, setDate] = useState(() => koreaDate(new Date()));
  const [places, setPlaces] = useState<SavedStop[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const activeTrips = tripsOnDate(trips, date);
  const queryKey = JSON.stringify(activeTrips.map(t => t.id).sort());
  const plans = activeTrips.map(trip => ({ trip, ...todayPlan(trip, places.filter(p => p.trip_id === trip.id), date) }));
  const { titles, titlesFailed, retryTitles } = usePlaceTitles(plans.flatMap(p => p.stops.filter(s => s.use_place_title && s.place_id).map(s => s.place_id!)));
  useEffect(() => {
    const update = () => setDate(koreaDate(new Date()));
    const interval = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', update); };
  }, []);
  useEffect(() => {
    let live = true;
    setError(''); setLoadedKey(''); setPlaces([]);
    const ids = JSON.parse(queryKey) as string[];
    if (!ids.length) { setLoadedKey(queryKey); return; }
    const db = getSupabase();
    if (!db) { setLoadedKey(queryKey); return; }
    void db.from('google_trip_stops').select('id,trip_id,place_id,label,minutes,use_place_title,cost_won,source_url,planned_day,stop_order').in('trip_id', ids).order('created_at').order('id').then(({ data, error }) => {
      if (!live) return;
      if (error) setError('Today’s places could not load. Please try again.');
      else { setPlaces(data ?? []); setLoadedKey(queryKey); }
    });
    return () => { live = false; };
  }, [queryKey, date, retry]);
  const ready = loadedKey === queryKey;
  return <section aria-label="Today’s itinerary" className="today-view">
    <div className="page-intro"><span className="eyebrow">ONE DAY, A LITTLE ADVENTURE</span><h1>Today</h1><p>{date} · Korea time (Asia/Seoul)</p></div>
    <div className="section-title"><p className="muted">Your plans for today, from your own and accepted shared trips.</p><button disabled={refreshing} onClick={async () => { setRefreshing(true); try { await onRefresh?.(); setDate(koreaDate(new Date())); setRetry(n => n + 1); } catch { setError('Could not refresh trips. Please try again.'); } finally { setRefreshing(false); } }}>{refreshing ? 'Refreshing…' : 'Refresh today'}</button></div>
    {error ? <p role="alert">{error}</p> : !ready ? <p role="status">Loading today’s itinerary…</p> : !activeTrips.length ? <div className="panel empty"><h2>No trips scheduled for today</h2><p>Add a start date to a trip in Trips to see its daily plan here.</p><button onClick={() => onOpenTrip()}>Open Trips</button></div> : <>
      <p className="muted">Visit times are estimates starting at 09:00. Travel uses the itinerary’s fixed 20-minute allowance plus a pace buffer. Check opening hours and actual routes before heading out. Directions opens Google Maps, where you can choose your starting point and travel mode.</p>
      {titlesFailed && <p role="alert">Some place titles are unavailable. Your stops are still listed. <button onClick={retryTitles}>Retry place titles</button></p>}
      <div className="today-trips">{plans.map(({ trip, day, stops, unscheduled }) => {
        const costs = summarizeCosts(stops);
        return <section className="panel" key={trip.id} aria-label={`${trip.title} today`}>
          <div className="section-title"><div><h2>{trip.title}</h2><p className="muted">Day {day} of {trip.days}{trip.access && ` · Shared by ${trip.ownerName}`}</p></div><button onClick={() => onOpenTrip(trip.id)}>View trip</button></div>
          <p><strong>Known costs today: {formatWon(costs.known)} per person</strong>{costs.unknown > 0 && ` · ${costs.unknown} with unknown cost`}</p>
          {trip.schedule?.review && <p className="notice">This itinerary has changed. Review the full trip before traveling.</p>}
          {!stops.length && <p className="muted">An open day to explore. Add places in Discover or review your trip.</p>}
          <ol className="today-stops">{stops.map(stop => {
            const title = stop.use_place_title ? titles[stop.place_id!] ?? (stop.label === 'Saved place' ? 'Saved place (title unavailable)' : stop.label) : stop.label;
            return <li key={stop.id}><div className="today-time"><time dateTime={`${date}T${clock(stop.start)}:00+09:00`}>{clock(stop.start)}</time><span className="muted">{clock(stop.finish)} finish</span></div><div className="today-stop-details"><h3>{title}</h3><p className="muted">{stop.duration} min visit · {costLabel(stop.cost_won)}</p>{stop.place_id && <div className="today-navigation"><a className="today-directions" href={googleDirectionsLink(stop.place_id, title)} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${title}`}>Directions ↗</a><a href={googlePlaceLink(stop.place_id)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title} in Google Maps`}>Open in Google Maps ↗</a></div>}<BlogSourceLink url={stop.source_url} /></div></li>;
          })}</ol>
          {unscheduled > 0 && <p className="muted">{unscheduled} {unscheduled === 1 ? 'place needs' : 'places need'} more time in this trip. Open the full itinerary to review.</p>}
        </section>;
      })}</div>
      <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>
    </>}
  </section>;
}
