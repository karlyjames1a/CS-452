'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { clock, dateFor, paceConfig, type Schedule, type Trip } from '../lib/planner';
import { combinedItineraryPlaces, planTripPlaces, sampleSchedule, moveTripStop, stopLayout, type StopPlacement, type ItineraryPlace } from '../lib/saved-place-itinerary';
import { useTripCategories } from '../lib/trip-categories';
import { usePlaceTitles } from '../lib/place-titles';
import { googlePlaceLink } from '../lib/google-places';
import { calendarFilename, exportTripCalendar } from '../lib/calendar-export';
import { sharingRpc } from '../lib/sharing';
import { BlogSourceField, BlogSourceLink } from './blog-source';
import { blogSourceUrl } from '../lib/blog-source';
import CalendarSubscription from './calendar-subscription';
import OpeningHours from './opening-hours';
import TripBudget, { StopCostFields } from './trip-budget';
import { costLabel, formatWon, parseWon, summarizeCosts } from '../lib/trip-costs';
export default function SavedPlaceItinerary({ trip, onSave }: {
  trip: Trip;
  onSave: (schedule: Schedule) => Promise<boolean>;
}) {
  const [googlePlaces, setGooglePlaces] = useState<ItineraryPlace[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const moving = useRef(false);
  const [editError, setEditError] = useState('');
  const [notice, setNotice] = useState('');
  const { categories, categoriesError } = useTripCategories();
  const { titles, titlesFailed, retryTitles } = usePlaceTitles((googlePlaces ?? []).filter(p => p.use_place_title && p.place_id).map(p => p.place_id!));
  useEffect(() => {
    let live = true;
    setGooglePlaces(null); setError(false);
    const db = getSupabase();
    if (!db) { setGooglePlaces([]); return; }
    void db.from('google_trip_stops').select('id,place_id,label,minutes,category_id,use_place_title,cost_won,source_url,planned_day,stop_order').eq('trip_id', trip.id).order('created_at').order('id').then(({ data, error }) => {
      if (live) { if (error) setError(true); else setGooglePlaces(data ?? []); }
    });
    return () => { live = false; };
  }, [trip.id, retry]);
  const selectionKey = JSON.stringify(trip.selected);
  useEffect(() => { setPreview(false); }, [trip.days, trip.pace, trip.start, selectionKey]);
  if (error) return <p role="alert">Saved places could not load. Check that all migrations through 202612070002_blog_sources.sql have been applied. <button onClick={() => setRetry(n => n + 1)}>Retry itinerary</button></p>;
  if (!googlePlaces) return <p role="status">Loading your itinerary…</p>;
  const displayPlaces = googlePlaces.map(p => ({ ...p,
    label: p.use_place_title ? titles[p.place_id!] ?? (p.label === 'Saved place' ? 'Saved place (title unavailable)' : p.label) : p.label,
    category: categories.find(c => c.id === p.category_id)?.name_en ?? 'Other',
  }));
  const selected = combinedItineraryPlaces(trip, displayPlaces);
  const plan = planTripPlaces(trip, displayPlaces, !preview);
  const projection = sampleSchedule(plan);
  async function changePlace(id: string, changes?: { label?: string; minutes: number; category_id: string; cost_won: number | null; source_url: string | null }) {
    const db = getSupabase();
    if (!db || busy) return;
    setBusy(true); setEditError(''); setNotice('');
    try {
      const query = changes
        ? db.from('google_trip_stops').update(changes)
        : db.from('google_trip_stops').delete();
      const { data, error } = await query.eq('id', id).eq('trip_id', trip.id).select('id');
      if (error || data?.length !== 1) throw new Error('save failed');
      setGooglePlaces(current => changes ? current!.map(p => p.id === id ? { ...p, ...changes } : p) : current!.filter(p => p.id !== id));
      setEditing(null); setPreview(false);
      setNotice(changes ? 'Item updated. Your itinerary has been recalculated.' : 'Item removed from this trip.');
    } catch {
      setEditError('Could not save this change. Your item has been kept. Try again.');
    } finally { setBusy(false); }
  }
  async function saveOrder(placements: StopPlacement[]) {
    if (busy || moving.current) return;
    moving.current = true; setBusy(true); setEditError(''); setNotice('');
    try {
      const saved = await sharingRpc<StopPlacement[]>('save_trip_stop_order', { target_trip: trip.id, placements, expected_layout: stopLayout(googlePlaces!), expected_days: trip.days, expected_pace: trip.pace });
      setGooglePlaces(current => current!.map(place => ({ ...place, ...saved.find(p => p.id === place.id) })));
      setPreview(false); setNotice('Stop order saved. Your itinerary and Today view use the updated plan.');
    } catch (e) { setEditError((e as Error).message); }
    finally { moving.current = false; setBusy(false); }
  }
  function moveStop(id: string, day: number, offset = 0) {
    setNotice('');
    try { void saveOrder(moveTripStop(trip, googlePlaces!, id, day, offset)); }
    catch (e) { setEditError((e as Error).message); }
  }
  function moveControls(place: { originalId: string; label: string }, day: number, position: number, count: number) {
    return <div className="stop-order-controls">
      <label>Move {place.label} to<select aria-label={`Day for ${place.label}`} value={day} disabled={busy || editing !== null} onChange={e => moveStop(place.originalId, Number(e.target.value))}>
        <option value={0}>Needs more time</option>{Array.from({ length: trip.days }, (_, i) => <option key={i + 1} value={i + 1}>Day {i + 1}{trip.start ? ` · ${dateFor(trip.start, i)}` : ''}</option>)}
      </select></label>
      {day > 0 && <div className="stop-order-buttons"><button disabled={busy || editing !== null || position === 0} aria-label={`Move ${place.label} earlier`} onClick={() => moveStop(place.originalId, day, -1)}>↑ Earlier</button><button disabled={busy || editing !== null || position === count - 1} aria-label={`Move ${place.label} later`} onClick={() => moveStop(place.originalId, day, 1)}>↓ Later</button></div>}
    </div>;
  }
  return <section aria-label="Your place itinerary" aria-busy={busy}>
    <TripBudget key={trip.id} tripId={trip.id} places={googlePlaces} />
    <h3>Selected places <span className="count">{selected.length}</span></h3>
    {!selected.length && <p className="muted">Add places from Discover or Wishlist to start planning.</p>}
    {editError && <p role="alert">{editError} <button disabled={busy} onClick={() => window.location.reload()}>Reload itinerary</button></p>}
    {notice && <p role="status">{notice}</p>}
    {titlesFailed && <p role="alert">Some place titles could not load. Your saved places are still in the itinerary. <button onClick={retryTitles}>Retry place titles</button></p>}
    <ul className="selected-list trip-items">{selected.map(place => <li key={place.id}>
      {editing === place.id ? <form aria-label={`Edit ${place.label}`} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const label = String(fields.get('label') ?? '').trim();
        const minutes = Number(fields.get('minutes'));
        const category_id = String(fields.get('category_id') ?? '');
        let cost_won: number | null = null;
        let source_url: string | null;
        const kind = fields.get('cost_kind');
        try {
          source_url = blogSourceUrl(fields.get('source_url'));
          if (kind === 'free') cost_won = 0;
          else if (kind === 'estimated') {
            cost_won = parseWon(String(fields.get('cost_won') ?? ''));
            if (cost_won == null || cost_won === 0) throw new Error('Enter a positive estimate, or choose Free or Unknown.');
          } else if (kind !== 'unknown') throw new Error('Choose a cost type.');
        } catch (e) { setEditError((e as Error).message); return; }
        if ((!place.use_place_title && (!label || label.length > 120)) || !categories.some(c => c.id === category_id) || !Number.isInteger(minutes) || minutes < 1 || minutes > 540) {
          setEditError('Choose a category, enter a valid name if needed, and a whole number of minutes between 1 and 540.'); return;
        }
        void changePlace(place.originalId, { ...(!place.use_place_title ? { label } : {}), minutes, category_id, cost_won, source_url });
      }}>
        <fieldset disabled={busy}>
          {!place.use_place_title && <label>Activity name<input name="label" defaultValue={place.label} required maxLength={120} autoFocus /></label>}
          <label>Category<select name="category_id" defaultValue={place.category_id ?? categories.find(c => c.slug === 'other')?.id ?? ''} required><option value="" disabled>Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></label>
          {categoriesError && <p role="alert">Categories could not load. Reload to try again.</p>}
          <label>Visit duration (minutes)<input name="minutes" type="number" defaultValue={place.minutes ?? 90} required min={1} max={540} step={1} /></label>
          <StopCostFields amount={place.cost_won} /><BlogSourceField value={place.source_url} />
          <div className="trip-item-actions"><button type="submit" className="primary">{busy ? 'Saving…' : 'Save changes'}</button><button type="button" onClick={() => { setEditing(null); setEditError(''); }}>Cancel</button></div>
        </fieldset>
      </form> : <><span>{place.label}<small className="muted"> · {place.category}{` · ${place.minutes ?? 90} min`} · {costLabel(place.cost_won)}</small>{place.use_place_title && place.place_id && <> · <a href={googlePlaceLink(place.place_id)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a></>} <BlogSourceLink url={place.source_url} /></span><div className="trip-item-actions">
        {<button disabled={busy} aria-label={`Edit ${place.label}`} onClick={() => { setEditing(place.id); setEditError(''); setNotice(''); }}>Edit</button>}
        <button disabled={busy} aria-label={`Remove ${place.label}`} onClick={() => {
          if (window.confirm(`Remove ${place.label} from this trip?`)) void changePlace(place.originalId);
        }}>Remove</button>
      </div></>}
    </li>)}</ul>
    <button className="primary" disabled={!selected.length || busy || editing !== null} onClick={() => setPreview(true)}>Create itinerary preview ↗</button>
    <div className="calendar-export">
      <button disabled={!trip.start || !plan.scheduled.length || busy || editing !== null} onClick={() => {
        let url: string | undefined;
        let anchor: HTMLAnchorElement | undefined;
        setEditError(''); setNotice('');
        try {
          const exported = exportTripCalendar(trip, displayPlaces);
          url = URL.createObjectURL(new Blob([exported.content], { type: 'text/calendar;charset=utf-8' }));
          anchor = document.createElement('a'); anchor.href = url; anchor.download = calendarFilename(trip.title);
          document.body.appendChild(anchor); anchor.click();
          setNotice(`Calendar file downloaded with ${exported.eventCount} stops.${exported.unscheduledCount ? ` ${exported.unscheduledCount} unscheduled stops were omitted.` : ''}`);
        } catch (e) { setEditError((e as Error).message); }
        finally { anchor?.remove(); if (url) { const downloadUrl = url; window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000); } }
      }}>Export to calendar (.ics)</button>
      <p className="muted">Import this file into Google Calendar or Outlook. Visit times follow Korea time; your calendar may display them in its own time zone. This is a copy of the current plan and won’t sync later edits. Repeated imports may create duplicates. Stops in Needs more time are omitted.</p>
      {!trip.start && <p className="muted">Set a trip start date to enable calendar export.</p>}
    </div>
    {trip.access !== 'editor' && <CalendarSubscription key={trip.id} tripId={trip.id} canCreate={!!trip.start && plan.scheduled.length > 0} />}
    {(selected.length > 0 || trip.schedule) && <div className="schedule"><div className="section-title"><h3>{preview ? 'Itinerary preview' : trip.schedule ? 'Saved itinerary' : 'Your itinerary'}</h3>{preview && <button className="primary" disabled={busy || editing !== null} onClick={async () => { if (await onSave(projection)) setPreview(false); }}>Save itinerary</button>}</div>
      <p className="muted">Days start with an automatic plan. Move stops to another day or use Earlier and Later to set their order. Changes save immediately and are shared with trip members. Google visits default to 90 minutes; use Edit to change the duration. Travel uses a fixed 20-minute allowance plus a pace buffer. Check actual routes and opening hours before traveling.</p>
      <button disabled={busy || editing !== null || !googlePlaces.some(p => p.planned_day != null)} onClick={() => void saveOrder(googlePlaces.map(p => ({ id: p.id, planned_day: null, stop_order: null })))}>Use automatic days and order</button>
      <OpeningHours key={trip.id} visits={Array.from({ length: trip.days }, (_, index) => {
        let time = 540;
        return plan.scheduled.filter(p => p.day === index + 1).flatMap((p, position) => {
          if (position) time += 20 + paceConfig[trip.pace].buffer;
          const start = time; time += p.duration;
          return p.place_id ? [{ id: p.place_id, label: p.label, date: trip.start ? dateFor(trip.start, index) : '', start, duration: p.duration }] : [];
        });
      }).flat()} />
      {trip.schedule?.review && !preview && <p className="notice">Your planning inputs changed. Review this itinerary or generate a new preview.</p>}
      {Array.from({ length: trip.days }, (_, index) => {
        let time = 540;
        const stops = plan.scheduled.filter(p => p.day === index + 1);
        const dayCost = summarizeCosts(stops);
        return <section className="day" key={index}><h4>Day {index + 1} {trip.start && <span>{dateFor(trip.start, index)}</span>}</h4><p className="muted">Known daily costs: {formatWon(dayCost.known)} per person{dayCost.unknown > 0 && ` · ${dayCost.unknown} with unknown cost`}</p>{!stops.length && <p className="muted">An open day to explore.</p>}{stops.map((place, position) => {
          if (position) time += 20 + paceConfig[trip.pace].buffer;
          const start = time; time += place.duration;
          return <div className="stop" key={place.id}><time>{clock(start)}</time><div><strong>{place.label}</strong>{place.use_place_title && place.place_id && <> · <a href={googlePlaceLink(place.place_id)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a></>}<small>{place.duration} min visit · {clock(time)} finish{position > 0 && ' · ~20 min travel (estimate)'} · {costLabel(place.cost_won)}</small>{moveControls(place, index + 1, position, stops.length)}</div></div>;
        })}</section>;
      })}
      {plan.unscheduled.length > 0 && <section className="day"><h4>Needs more time</h4>{plan.unscheduled.map((place, position) => <div className="unscheduled-stop" key={place.id}><p><strong>{place.label}</strong> · {place.reason} · {costLabel(place.cost_won)}</p>{moveControls(place, 0, position, plan.unscheduled.length)}</div>)}</section>}
    </div>}
  </section>;
}
