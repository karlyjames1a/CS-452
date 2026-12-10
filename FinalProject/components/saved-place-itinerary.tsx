'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { clock, dateFor, dayPace, paceConfig, type Trip } from '../lib/planner';
import { combinedItineraryPlaces, planTripPlaces, stopLayout, type StopPlacement, type ItineraryPlace } from '../lib/saved-place-itinerary';
import { useTripCategories } from '../lib/trip-categories';
import { usePlaceTitles } from '../lib/place-titles';
import { googlePlaceLink } from '../lib/google-places';
import { calendarFilename, exportTripCalendar } from '../lib/calendar-export';
import { sharingRpc } from '../lib/sharing';
import { BlogSourceField, BlogSourceLink } from './blog-source';
import { blogSourceUrl } from '../lib/blog-source';
import CalendarSubscription from './calendar-subscription';
import OpeningHours from './opening-hours';
import AIItinerary from './ai-itinerary';
import type { AIProposal } from '../lib/ai-itinerary';
import RouteTravel, { useRouteTravel } from './route-travel';
import { routeKey, travelMinutes } from '../lib/route-times';
import TripBudget, { StopCostFields } from './trip-budget';
import { costLabel, formatWon, parseWon, summarizeCosts } from '../lib/trip-costs';
export default function SavedPlaceItinerary({ trip, onDayPace }: {
  trip: Trip;
  onDayPace: (day: number, pace: Trip['pace']) => Promise<void>;
}) {
  const [googlePlaces, setGooglePlaces] = useState<ItineraryPlace[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const moving = useRef(false);
  const [editError, setEditError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewVisible, setPreviewVisible] = useState(false);
  const [settingsPanel, setSettingsPanel] = useState<'places' | 'pace' | null>(null);
  const settingsId = useId();
  const [calendarMethod, setCalendarMethod] = useState<'download' | 'subscribe'>('download');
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
  const travel = useRouteTravel(trip, googlePlaces ?? []);
  if (error) return <p role="alert">Saved places could not load. Check that all migrations through 202612070002_blog_sources.sql have been applied. <button onClick={() => setRetry(n => n + 1)}>Retry itinerary</button></p>;
  if (!googlePlaces) return <p role="status">Loading your itinerary…</p>;
  const displayPlaces = googlePlaces.map(p => ({ ...p,
    label: p.use_place_title ? titles[p.place_id!] ?? (p.label === 'Saved place' ? 'Saved place (title unavailable)' : p.label) : p.label,
    category: categories.find(c => c.id === p.category_id)?.name_en ?? 'Other',
  }));
  const selected = combinedItineraryPlaces(trip, displayPlaces);
  const plan = planTripPlaces(trip, displayPlaces);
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
      setEditing(null);
      setNotice(changes ? 'Item updated. Your itinerary has been recalculated.' : 'Item removed from this trip.');
    } catch {
      setEditError('Could not save this change. Your item has been kept. Try again.');
    } finally { setBusy(false); }
  }
  async function saveOrder(placements: StopPlacement[], proposal?: AIProposal): Promise<boolean> {
    if (busy || moving.current) return false;
    moving.current = true; setBusy(true); setEditError(''); setNotice('');
    try {
      const saved = await sharingRpc<StopPlacement[]>('save_trip_stop_order', { target_trip: trip.id, placements, expected_layout: proposal?.layout ?? stopLayout(googlePlaces!), expected_days: proposal?.days ?? trip.days, expected_pace: proposal?.pace ?? trip.pace, expected_day_paces: proposal?.dayPaces ?? trip.dayPaces ?? {} });
      setGooglePlaces(current => current!.map(place => ({ ...place, ...saved.find(p => p.id === place.id) })));
      setNotice(proposal ? 'AI plan applied. Your itinerary and Today view use the updated plan.' : 'Stop order saved. Your itinerary and Today view use the updated plan.');
      return true;
    } catch (e) { setEditError((e as Error).message); return false; }
    finally { moving.current = false; setBusy(false); }
  }
  return <section aria-label="Your place itinerary" aria-busy={busy}>
    <TripBudget key={trip.id} tripId={trip.id} places={googlePlaces} />
    {!selected.length && <p className="muted">Add places from Discover or Wishlist to start planning.</p>}
    {editError && <p role="alert">{editError} <button disabled={busy} onClick={() => window.location.reload()}>Reload itinerary</button></p>}
    {notice && <p role="status">{notice}</p>}
    {titlesFailed && <p role="alert">Some place titles could not load. Your saved places are still in the itinerary. <button onClick={retryTitles}>Retry place titles</button></p>}
    <AIItinerary trip={trip} places={googlePlaces} labels={displayPlaces} disabled={busy || editing !== null || travel.busy} onApply={proposal => saveOrder(proposal.placements, proposal)} onPreviewChange={setPreviewVisible} />
    <div className="schedule" hidden={previewVisible || !googlePlaces.some(p => p.planned_day != null)}><div className="section-title"><h3>Your saved itinerary</h3></div>
      <p className="muted">Create and apply a new AI preview to change your itinerary’s days and order.</p>
      <RouteTravel travel={travel} places={displayPlaces} />
      <OpeningHours key={trip.id} visits={Array.from({ length: trip.days }, (_, index) => {
        let time = 540;
        return plan.scheduled.filter(p => p.day === index + 1).flatMap((p, position, stops) => {
          if (position) time += travelMinutes(travel.times, stops[position - 1].place_id, p.place_id) + paceConfig[dayPace(trip, index + 1)].buffer;
          const start = time; time += p.duration;
          return p.place_id ? [{ id: p.place_id, label: p.label, date: trip.start ? dateFor(trip.start, index) : '', start, duration: p.duration }] : [];
        });
      }).flat()} />
      {Array.from({ length: trip.days }, (_, index) => {
        let time = 540;
        const stops = plan.scheduled.filter(p => p.day === index + 1);
        const dayCost = summarizeCosts(stops);
        return <section className="day" key={index}><h4>Day {index + 1} {trip.start && <span>{dateFor(trip.start, index)}</span>}</h4><p className="muted">Known daily costs: {formatWon(dayCost.known)} per person{dayCost.unknown > 0 && ` · ${dayCost.unknown} with unknown cost`}</p>{!stops.length && <p className="muted">An open day to explore.</p>}{stops.map((place, position) => {
          if (position) time += travelMinutes(travel.times, stops[position - 1].place_id, place.place_id) + paceConfig[dayPace(trip, index + 1)].buffer;
          const start = time; time += place.duration;
          return <div className="stop" key={place.id}><time>{clock(start)}</time><div><strong>{place.label}</strong>{place.use_place_title && place.place_id && <> · <a href={googlePlaceLink(place.place_id)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a></>}<small>{place.duration} min visit · {clock(time)} finish{time - 540 > paceConfig[dayPace(trip, index + 1)].capacity && <span className="notice"> · Beyond this day’s pace allowance—move or shorten a stop.</span>} · {costLabel(place.cost_won)}</small>{position > 0 && <p><strong>{travelMinutes(travel.times, stops[position - 1].place_id, place.place_id)} min travel from {stops[position - 1].label}</strong> · {travel.times[routeKey(stops[position - 1].place_id, place.place_id)] !== undefined ? 'Google estimate' : 'Fallback estimate'} · {paceConfig[dayPace(trip, index + 1)].buffer} min pace buffer added separately</p>}</div></div>;
        })}</section>;
      })}
      {plan.unscheduled.length > 0 && <section className="day"><h4>Needs more time</h4>{plan.unscheduled.map(place => <div className="unscheduled-stop" key={place.id}><p><strong>{place.label}</strong> · {place.reason} · {costLabel(place.cost_won)}</p></div>)}</section>}
    </div>
    <section className="calendar-options" aria-label="Export calendar">
      <h3>Export calendar</h3>
      <p className="muted">Choose how to add this trip to Google Calendar or Outlook.</p>
      <div className="calendar-methods" role="group" aria-label="Calendar export method">
        <button type="button" aria-pressed={calendarMethod === 'download'} aria-controls={`${settingsId}-calendar-download`} onClick={() => setCalendarMethod('download')}>Download a file</button>
        {trip.access !== 'editor' && <button type="button" aria-pressed={calendarMethod === 'subscribe'} aria-controls={`${settingsId}-calendar-subscribe`} onClick={() => setCalendarMethod('subscribe')}>Subscribe for updates</button>}
      </div>
    <div id={`${settingsId}-calendar-download`} className="calendar-export" hidden={calendarMethod !== 'download'}>
      <button disabled={!trip.start || !plan.scheduled.length || busy || editing !== null} onClick={() => {
        let url: string | undefined;
        let anchor: HTMLAnchorElement | undefined;
        setEditError(''); setNotice('');
        try {
          const exported = exportTripCalendar(trip, displayPlaces, new Date(), false, travel.times);
          url = URL.createObjectURL(new Blob([exported.content], { type: 'text/calendar;charset=utf-8' }));
          anchor = document.createElement('a'); anchor.href = url; anchor.download = calendarFilename(trip.title);
          document.body.appendChild(anchor); anchor.click();
          setNotice(`Calendar file downloaded with ${exported.eventCount} stops.${exported.unscheduledCount ? ` ${exported.unscheduledCount} unscheduled stops were omitted.` : ''}`);
        } catch (e) { setEditError((e as Error).message); }
        finally { anchor?.remove(); if (url) { const downloadUrl = url; window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000); } }
      }}>Download calendar file (.ics)</button>
      <p className="muted">Import this file into Google Calendar or Outlook. Visit times follow Korea time; your calendar may display them in its own time zone. This is a copy of the current plan and won’t sync later edits. Repeated imports may create duplicates. Stops in Needs more time are omitted.</p>
      <p className="muted">Google Calendar: Settings → Import &amp; export → Import. Outlook: Add calendar → Upload from file.</p>
      {!trip.start && <p className="muted">Set a trip start date to enable calendar export.</p>}
    </div>
      {trip.access !== 'editor' ? <div id={`${settingsId}-calendar-subscribe`} hidden={calendarMethod !== 'subscribe'}><CalendarSubscription key={trip.id} tripId={trip.id} canCreate={!!trip.start && plan.scheduled.length > 0} /></div> : <p className="muted">Only the trip owner can create a subscription link. You can download a calendar file.</p>}
    </section>
    <div className="itinerary-settings-actions" aria-label="Itinerary settings">
      <button type="button" aria-expanded={settingsPanel === 'places'} aria-controls={`${settingsId}-places`} disabled={busy || editing !== null} onClick={() => setSettingsPanel(current => current === 'places' ? null : 'places')}>Manage saved places ({selected.length})</button>
      <button type="button" aria-expanded={settingsPanel === 'pace'} aria-controls={`${settingsId}-pace`} disabled={busy || editing !== null || travel.busy} onClick={() => setSettingsPanel(current => current === 'pace' ? null : 'pace')}>Daily pace settings</button>
    </div>
    <section id={`${settingsId}-places`} className="itinerary-settings-panel" hidden={settingsPanel !== 'places'} aria-label="Manage saved places"><h3>Manage saved places ({selected.length})</h3>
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
    </section>
    <section id={`${settingsId}-pace`} className="itinerary-settings-panel" hidden={settingsPanel !== 'pace'} aria-label="Daily pace settings"><h3>Daily pace settings</h3>{Array.from({ length: trip.days }, (_, index) => <div key={index}><label>Pace for day {index + 1}<select aria-label={`Pace for day ${index + 1}`} value={dayPace(trip, index + 1)} disabled={busy || editing !== null || travel.busy} onChange={async e => {
          const value = e.target.value as Trip['pace']; setBusy(true); setEditError(''); setNotice('');
          try { await onDayPace(index + 1, value); setNotice('Day pace saved. Your itinerary has been recalculated.'); }
          catch (error) { setEditError((error as Error).message); }
          finally { setBusy(false); }
        }}>{Object.keys(paceConfig).map(pace => <option key={pace}>{pace}</option>)}</select></label></div>)}</section>
  </section>;
}
