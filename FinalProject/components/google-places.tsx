'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { googlePlaceLink, type GooglePlace } from '../lib/google-places';
type SavedStop = { id: string; place_id: string; label: string; day: number };
type MapApi = {
  Map: new (element: HTMLElement, options: object) => { fitBounds(bounds: unknown): void };
  LatLngBounds: new () => { extend(point: { lat: number; lng: number }): void };
  marker: { AdvancedMarkerElement: new (options: object) => { map: unknown } };
};
export default function GooglePlaces({ tripId, days }: { tripId?: string; days: number }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GooglePlace[]>([]);
  const [selected, setSelected] = useState<GooglePlace>();
  const [saved, setSaved] = useState<SavedStop[]>([]);
  const [details, setDetails] = useState<Record<string, GooglePlace>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [searched, setSearched] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const mapKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  useEffect(() => {
    setSaved([]); setDetails({}); setSelected(undefined); setError(''); setNotice('');
    let live = true;
    if (tripId) {
      const db = getSupabase();
      if (db) void db.from('google_trip_stops').select('id,place_id,label,day').eq('trip_id', tripId).order('created_at').then(({ data, error }) => {
        if (live) { if (error) setError('Saved Google stops could not load. Apply the Google places migration, then retry.'); else setSaved(data ?? []); }
      });
    }
    return () => { live = false; request.current?.abort(); };
  }, [tripId]);
  useEffect(() => {
    if (!loaded || !container.current) return;
    const api = (window as unknown as { google?: { maps: MapApi } }).google?.maps;
    if (!api) return;
    const points = [...new Map([...results, ...Object.values(details)].map(p => [p.id, p])).values()];
    const map = new api.Map(container.current, { center: selected ? { lat: selected.lat, lng: selected.lng } : { lat: 35.8242, lng: 127.148 }, zoom: selected ? 15 : 12, mapId: 'DEMO_MAP_ID', streetViewControl: false });
    const markers = points.map(p => new api.marker.AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, title: p.name }));
    if (!selected && points.length) { const bounds = new api.LatLngBounds(); points.forEach(p => bounds.extend({ lat: p.lat, lng: p.lng })); map.fitBounds(bounds); }
    return () => { markers.forEach(marker => { marker.map = null; }); };
  }, [loaded, results, details, selected]);
  async function lookup(params: Record<string, string>) {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const session = await getSupabase()?.auth.getSession();
    const token = session?.data.session?.access_token;
    if (!token) throw new Error('Connect your private session to search Google places.');
    const response = await fetch(`/api/places?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Google places could not load.');
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return body.results as GooglePlace[];
  }
  async function search() {
    setBusy(true); setError(''); setNotice(''); setResults([]); setSelected(undefined); setSearched(false);
    try { setResults(await lookup({ q: query.trim() })); setSearched(true); }
    catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Search failed.'); }
    finally { setBusy(false); }
  }
  async function refresh(stop: SavedStop) {
    setBusy(true); setError('');
    try {
      const [place] = await lookup({ id: stop.place_id });
      if (!place) throw new Error('This place is no longer available from Google.');
      setDetails(current => ({ ...current, [place.id]: place })); setSelected(place);
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Could not load place.'); }
    finally { setBusy(false); }
  }
  return <section className="blog-search google-places" aria-labelledby="google-heading">
    <span className="eyebrow">TURN YOUR FINDS INTO STOPS</span><h2 id="google-heading">Find your place</h2>
    <p className="muted">Read a blog, then enter a place name and city here. Confirm the correct branch before adding it.</p>
    <form className="blog-form" onSubmit={e => { e.preventDefault(); void search(); }}><label htmlFor="google-query">Place name and city<input id="google-query" placeholder="Enter a place name and city" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={160} required /></label><button className="primary" disabled={busy}>Search Google places</button></form>
    {busy && <p role="status">Loading places…</p>}{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {mapKey ? <><Script id="google-maps" src={`https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: mapKey, libraries: 'marker', v: 'weekly' })}`} strategy="afterInteractive" onReady={() => setLoaded(true)} onError={() => setError('The Google map could not load. You can still use the place links.')} /><div ref={container} className="google-map" role="region" aria-label="Google map of searched places" /></> : <p className="muted">Map setup: add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to enable the interactive Google map. Place search and Google Maps links work separately.</p>}
    {searched && results.length === 0 && <p role="status">No matches. Try the Korean name or a nearby district.</p>}
    <div className="blog-results">{results.map(p => <article className="blog-result" key={p.id}><h3>{p.name}</h3><p>{p.address}</p><div className="card-actions"><button onClick={() => setSelected(p)} aria-pressed={selected?.id === p.id}>Select place</button><a href={googlePlaceLink(p.id)} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a></div></article>)}</div>
    <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>
    {selected && <div className="panel"><h3>Selected: {selected.name}</h3>{tripId ? <form onSubmit={async e => {
      e.preventDefault(); const form = e.currentTarget, fields = new FormData(form); const db = getSupabase(); if (!db) return;
      setBusy(true); setError(''); setNotice('');
      try {
        const { data, error } = await db.from('google_trip_stops').insert({ trip_id: tripId, place_id: selected.id, label: String(fields.get('label')).trim(), day: Number(fields.get('day')) }).select('id,place_id,label,day').single();
        if (error) throw new Error(error.code === '23505' ? 'This place is already in your trip.' : 'Could not save this stop. Check the migration and trip length, then retry.');
        setSaved(current => [...current, data]); setDetails(current => ({ ...current, [selected.id]: selected })); setNotice('Google stop saved to this trip.'); form.reset();
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not save stop.'); } finally { setBusy(false); }
    }}><label>Your activity name<input name="label" placeholder="e.g. Morning history walk" required maxLength={120} /></label><label>Day<select name="day">{Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label><button className="primary" disabled={busy || saved.length >= 100}>Add Google stop to trip</button></form> : <p>Create or open a trip in Trips to save this place.</p>}</div>}
    {tripId && <><h3>Your Google stops</h3><p className="muted">Choose a day for each stop. These are separate from the sample itinerary preview; no automatic routing or AI scheduling yet.</p>{!saved.length && <p>No Google stops saved yet.</p>}<ul className="selected-list">{saved.map(s => <li key={s.id}><div><strong>{s.label}</strong><small> · Day {s.day}{s.day > days ? ' — outside current trip length' : ''}</small>{details[s.place_id] && <p>{details[s.place_id].name} · {details[s.place_id].address}</p>}<div className="card-actions"><button disabled={busy} onClick={() => void refresh(s)}>Show on map</button><a href={googlePlaceLink(s.place_id)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a><button disabled={busy} onClick={async () => {
      const db = getSupabase(); if (!db) return; setBusy(true); setError('');
      try { const { error } = await db.from('google_trip_stops').delete().eq('id', s.id).eq('trip_id', tripId!); if (error) throw error; setSaved(current => current.filter(stop => stop.id !== s.id)); setDetails(current => { const next = { ...current }; delete next[s.place_id]; return next; }); setResults(current => current.filter(p => p.id !== s.place_id)); if (selected?.id === s.place_id) setSelected(undefined); }
      catch { setError('Could not remove the stop. Please retry.'); } finally { setBusy(false); }
    }}>Remove {s.label}</button></div></div></li>)}</ul></>}
  </section>;
}
