'use client';
import Script from 'next/script';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { getSupabase } from '../lib/supabase';
import { googlePlaceLink, type GooglePlace } from '../lib/google-places';
export type PlaceSearchState = { query: string; results: GooglePlace[]; searched: boolean };
export const emptyPlaceSearch: PlaceSearchState = { query: '', results: [], searched: false };
type SavedStop = { id: string; place_id: string; label: string; day: number };
type MapApi = {
  Map: new (element: HTMLElement, options: object) => { fitBounds(bounds: unknown): void };
  LatLngBounds: new () => { extend(point: { lat: number; lng: number }): void };
  marker: { AdvancedMarkerElement: new (options: object) => { map: unknown } };
};
export default function GooglePlaces({ tripId, tripTitle, days, showMap = true, wishlistOnly = false, searchState, onSearchChange }: { tripId?: string; tripTitle?: string; days: number; showMap?: boolean; wishlistOnly?: boolean; searchState?: PlaceSearchState; onSearchChange?: Dispatch<SetStateAction<PlaceSearchState>> }) {
  const [wishlist, setWishlist] = useState<Omit<SavedStop, 'day'>[]>([]);
  const [action, setAction] = useState<'trip' | 'wishlist'>('trip');
  const [wishlistReady, setWishlistReady] = useState(false);
  const [localSearch, setLocalSearch] = useState(emptyPlaceSearch);
  const { query, results, searched } = searchState ?? localSearch;
  const setSearch = onSearchChange ?? setLocalSearch;
  const setQuery = (query: string) => setSearch(current => ({ ...current, query }));
  const setResults = (value: GooglePlace[] | ((current: GooglePlace[]) => GooglePlace[])) => setSearch(current => ({ ...current, results: typeof value === 'function' ? value(current.results) : value }));
  const setSearched = (searched: boolean) => setSearch(current => ({ ...current, searched }));
  const [selected, setSelected] = useState<GooglePlace>();
  const [saved, setSaved] = useState<SavedStop[]>([]);
  const [details, setDetails] = useState<Record<string, GooglePlace>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const selectionPanel = useRef<HTMLDivElement>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  useEffect(() => {
    if (!selected) return;
    selectionPanel.current?.scrollIntoView({ block: 'center' });
    selectionPanel.current?.focus({ preventScroll: true });
  }, [selected, action, selectionVersion]);
  function choose(place: GooglePlace | undefined, nextAction: 'trip' | 'wishlist') {
    setAction(nextAction); setSelected(place); setNotice(''); setSelectionVersion(v => v + 1);
  }
  const request = useRef<AbortController | null>(null);
  const mapKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  useEffect(() => {
    let live = true;
    const db = getSupabase();
    if (db) void db.from('google_wishlist_items').select('id,place_id,label').order('created_at').then(({ data, error }) => {
      if (!live) return;
      if (error) setError('Google wishlist could not load. Apply the Google wishlist migration, then reload.');
      else { setWishlist(data ?? []); setWishlistReady(true); }
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    setSaved([]); setError(''); setNotice('');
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
    if (!showMap || !loaded || !container.current) return;
    const api = (window as unknown as { google?: { maps: MapApi } }).google?.maps;
    if (!api) return;
    const points = [...new Map([...results, ...Object.values(details)].map(p => [p.id, p])).values()];
    const map = new api.Map(container.current, { center: selected ? { lat: selected.lat, lng: selected.lng } : { lat: 35.8242, lng: 127.148 }, zoom: selected ? 15 : 12, mapId: 'DEMO_MAP_ID', streetViewControl: false });
    const markers = points.map(p => new api.marker.AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, title: p.name }));
    if (!selected && points.length) { const bounds = new api.LatLngBounds(); points.forEach(p => bounds.extend({ lat: p.lat, lng: p.lng })); map.fitBounds(bounds); }
    return () => { markers.forEach(marker => { marker.map = null; }); };
  }, [showMap, loaded, results, details, selected]);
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
  async function refresh(stop: Pick<SavedStop, 'place_id'>) {
    setBusy(true); setError('');
    try {
      const [place] = await lookup({ id: stop.place_id });
      if (!place) throw new Error('This place is no longer available from Google.');
      setDetails(current => ({ ...current, [place.id]: place })); setSelected(place);
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Could not load place.'); }
    finally { setBusy(false); }
  }
  return <section className="blog-search google-places" aria-labelledby="google-heading">
    <span className="eyebrow">{wishlistOnly ? 'KEEP YOUR GOOD FINDS' : 'TURN YOUR FINDS INTO STOPS'}</span><h2 id="google-heading">{wishlistOnly ? 'Your saved Google places' : 'Find your place'}</h2>
    {!wishlistOnly && <><p className="muted">Read a blog, then enter a place name and city here. Confirm the correct branch before adding it.</p>
    <form className="blog-form" onSubmit={e => { e.preventDefault(); void search(); }}><label htmlFor="google-query">Place name and city<input id="google-query" placeholder="Enter a place name and city" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={160} required /></label><button className="primary" disabled={busy}>Search Google places</button></form></>}
    {busy && <p role="status">Loading places…</p>}{!selected && error && <p role="alert">{error}</p>}{!selected && notice && <p role="status">{notice}</p>}
    {showMap && (mapKey ? <><Script id="google-maps" src={`https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: mapKey, libraries: 'marker', v: 'weekly' })}`} strategy="afterInteractive" onReady={() => setLoaded(true)} onError={() => setError('The Google map could not load. You can still use the place links.')} /><div ref={container} className="google-map" role="region" aria-label="Google map of searched places" /></> : <p className="muted">Map setup: add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to enable the interactive Google map. Place search and Google Maps links work separately.</p>)}
    {searched && results.length === 0 && <p role="status">No matches. Try the Korean name or a nearby district.</p>}
    <div className="cards google-cards">{(wishlistOnly ? wishlist : results).map((item, index) => {
      const p = wishlistOnly ? details['place_id' in item ? item.place_id : item.id] : item as GooglePlace;
      const id = 'place_id' in item ? item.place_id : item.id;
      const savedItem = wishlist.find(w => w.place_id === id);
      const title = wishlistOnly && 'label' in item ? item.label : p?.name;
      return <article className="place" key={id}>
        <div className={`place-art art-${index % 3}`} aria-hidden="true"><span>여행</span><small>{wishlistOnly ? 'SAVED PLACE' : 'GOOGLE PLACE'} · {String(index + 1).padStart(2, '0')}</small></div>
        <div className="place-body"><div className="eyebrow">{wishlistOnly ? 'Wishlist' : 'Place search'} <span>· Google Maps</span></div><h3 className="google-card-title">{title}</h3>
          {p && <><p className="local">{p.address}</p><p>{p.description || 'No description available'}</p></>}
          {!p && <p>Load current place details to see its address and description.</p>}
          <a href={googlePlaceLink(id)} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
          <div className="card-actions">
            {wishlistOnly ? <button disabled={busy} onClick={async () => {
              const db = getSupabase(); if (!db) return; setBusy(true); setError('');
              try { const { error } = await db.from('google_wishlist_items').delete().eq('id', item.id); if (error) throw error; setWishlist(current => current.filter(w => w.id !== item.id)); setNotice('Removed from wishlist.'); }
              catch { setError('Could not remove this saved place. Please retry.'); } finally { setBusy(false); }
            }}>Remove {title}</button> : <button disabled={busy || !wishlistReady || !!savedItem} onClick={() => { choose(p, 'wishlist'); }}>{savedItem ? '♥ Saved' : '♡ Save'}</button>}
            <button disabled={busy} onClick={() => { setAction('trip'); if (p) choose(p, 'trip'); else void refresh({ place_id: id }); }}>+ Add to trip</button>
          </div>
          {wishlistOnly && <button className="text-button" disabled={busy} onClick={() => { setAction('trip'); void refresh({ place_id: id }); }}>Load place details</button>}
        </div>
      </article>;
    })}</div>
    {wishlistOnly && wishlistReady && !wishlist.length && <p>No Google places saved yet. Save a place from Discover to start your collection.</p>}
    <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>
    {selected && <div ref={selectionPanel} tabIndex={-1} className="panel" role="region" aria-label={action === 'wishlist' ? 'Save selected place to wishlist' : 'Add selected place to trip'}><h3>Selected: {selected.name}</h3>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{action === 'trip' && tripId && <p>Adding to <strong>{tripTitle || 'your selected trip'}</strong>. Enter your activity name and choose a day, then confirm below.</p>}{action === 'wishlist' ? <form onSubmit={async e => {
      e.preventDefault(); const form = e.currentTarget; const label = String(new FormData(form).get('label') ?? '').trim();
      const db = getSupabase(); if (!db || !label) return; setBusy(true); setError(''); setNotice('');
      try {
        const { data, error } = await db.from('google_wishlist_items').insert({ place_id: selected.id, label }).select('id,place_id,label').single();
        if (error) throw new Error(error.code === '23505' ? 'This place is already in your wishlist.' : 'Could not save this place. Apply the Google wishlist migration, then retry.');
        setWishlist(current => [...current, data]); setDetails(current => ({ ...current, [selected.id]: selected })); setNotice('Place saved to your wishlist.'); setSelected(undefined);
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not save place.'); } finally { setBusy(false); }
    }}><label>Your wishlist name<input name="label" placeholder="Give this find your own name" required pattern=".*\S.*" maxLength={120} /></label><button className="primary" disabled={busy || !wishlistReady}>Save to wishlist</button></form> : tripId ? <form onSubmit={async e => {
      e.preventDefault(); const form = e.currentTarget, fields = new FormData(form); const db = getSupabase(); if (!db) { setError('Connect Supabase to save Google places to a trip.'); return; }
      setBusy(true); setError(''); setNotice('');
      try {
        const { data, error } = await db.from('google_trip_stops').insert({ trip_id: tripId, place_id: selected.id, label: String(fields.get('label')).trim(), day: Number(fields.get('day')) }).select('id,place_id,label,day').single();
        if (error) {
          const message = error.code === '23505' ? 'This place is already in your trip.'
            : ['42P01', 'PGRST205'].includes(error.code) ? 'Trip saving is not set up yet. Run migration 202612010002_google_places.sql in Supabase, then reload.'
            : error.code === '42501' ? 'This trip is not accessible to your current session. Reload the page and select a trip you own.'
            : error.code === '23514' ? 'Check the activity name and day, then retry.'
            : 'Could not save this stop. Please retry. If it continues, check your connection and Supabase setup.';
          throw new Error(message);
        }
        setSaved(current => [...current, data]); setDetails(current => ({ ...current, [selected.id]: selected })); setNotice('Google stop saved to this trip.'); form.reset();
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not save stop.'); } finally { setBusy(false); }
    }}><label>Your activity name<input name="label" placeholder="e.g. Morning history walk" required pattern=".*\S.*" maxLength={120} /></label><label>Day<select name="day">{Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label><button className="primary" disabled={busy || saved.length >= 100}>Add Google stop to trip</button></form> : <p>Create or open a trip in Trips to save this place.</p>}</div>}
    {tripId && !wishlistOnly && <><h3>Your Google stops</h3><p className="muted">Choose a day for each stop. These are separate from the sample itinerary preview; no automatic routing or AI scheduling yet.</p>{!saved.length && <p>No Google stops saved yet.</p>}<ul className="selected-list">{saved.map(s => <li key={s.id}><div><strong>{s.label}</strong><small> · Day {s.day}{s.day > days ? ' — outside current trip length' : ''}</small>{details[s.place_id] && <><p>{details[s.place_id].name} · {details[s.place_id].address}</p><p>{details[s.place_id].description || 'No description available'}</p></>}<div className="card-actions"><button disabled={busy} onClick={() => void refresh(s)}>{showMap ? 'Show on map' : 'Load place details'}</button><a href={googlePlaceLink(s.place_id)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a><button disabled={busy} onClick={async () => {
      const db = getSupabase(); if (!db) return; setBusy(true); setError('');
      try { const { error } = await db.from('google_trip_stops').delete().eq('id', s.id).eq('trip_id', tripId!); if (error) throw error; setSaved(current => current.filter(stop => stop.id !== s.id)); setDetails(current => { const next = { ...current }; delete next[s.place_id]; return next; }); setResults(current => current.filter(p => p.id !== s.place_id)); if (selected?.id === s.place_id) setSelected(undefined); }
      catch { setError('Could not remove the stop. Please retry.'); } finally { setBusy(false); }
    }}>Remove {s.label}</button></div></div></li>)}</ul></>}
  </section>;
}
