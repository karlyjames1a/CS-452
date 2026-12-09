'use client';
import { BlogSourceField, BlogSourceLink } from './blog-source';
import { blogSourceUrl } from '../lib/blog-source';
import { useRecentSearches } from './recent-searches';
import { StopCostFields } from './trip-budget';
import { stopCostFromForm } from '../lib/trip-costs';
import Script from 'next/script';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { getSupabase } from '../lib/supabase';
import { destinationWarning } from '../lib/trip-destination';
import { googlePlaceLink, type GooglePlace } from '../lib/google-places';
import { rememberPlaceTitle } from '../lib/place-titles';
import { useTripCategories } from '../lib/trip-categories';
export type PlaceSearchState = { rerun?: string; query: string; results: GooglePlace[]; searched: boolean };
export const emptyPlaceSearch: PlaceSearchState = { query: '', results: [], searched: false };
type SavedStop = { id: string; place_id: string; label: string; day: number; source_url?: string | null };
type MapApi = {
  Map: new (element: HTMLElement, options: object) => { fitBounds(bounds: unknown): void };
  LatLngBounds: new () => { extend(point: { lat: number; lng: number }): void };
  marker: { AdvancedMarkerElement: new (options: object) => { map: unknown } };
};
export default function GooglePlaces({ sourceUrl, onClearSource, userId, tripId, tripTitle, days, showMap = true, wishlistOnly = false, searchState, onSearchChange }: { onClearSource?: () => void; sourceUrl?: string; userId?: string; tripId?: string; tripTitle?: string; days: number; showMap?: boolean; wishlistOnly?: boolean; searchState?: PlaceSearchState; onSearchChange?: Dispatch<SetStateAction<PlaceSearchState>> }) {
  const history = useRecentSearches('places', userId);
  const [wishlist, setWishlist] = useState<Omit<SavedStop, 'day'>[]>([]);
  const { categories, categoriesError } = useTripCategories();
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
  const [savedReady, setSavedReady] = useState(false);
  const [wishlistCategories, setWishlistCategories] = useState<Record<string, string>>({});
  const currentTrip = useRef(tripId);
  currentTrip.current = tripId;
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
    if (nextAction === 'trip' && place && saved.some(stop => stop.place_id === place.id)) {
      setSelected(undefined); setError('');
      setNotice(`This place has already been added to ${tripTitle || 'your selected trip'}. Open Trips to view or edit it.`);
      return;
    }
    if (place) rememberPlaceTitle(place.id, place.name);
    setAction(nextAction); setSelected(place); setNotice(''); setSelectionVersion(v => v + 1);
  }
  const selectedSource = sourceUrl ?? wishlist.find(item => item.place_id === selected?.id)?.source_url;
  const request = useRef<AbortController | null>(null);
  const mapKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  useEffect(() => {
    let live = true;
    const db = getSupabase();
    if (db) void db.from('google_wishlist_items').select('id,place_id,label,source_url').order('created_at').then(({ data, error }) => {
      if (!live) return;
      if (error) setError('Google wishlist could not load. Apply the Google wishlist and blog source migrations, then reload.');
      else { setWishlist(data ?? []); setWishlistReady(true); }
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    setSaved([]); setSavedReady(false); setError(''); setNotice('');
    let live = true;
    if (tripId) {
      const db = getSupabase();
      if (db) void db.from('google_trip_stops').select('id,place_id,label,day,source_url').eq('trip_id', tripId).order('created_at').then(({ data, error }) => {
        if (live) { if (error) setError('Saved Google stops could not load. Reload to retry.'); else { setSaved(data ?? []); setSavedReady(true); } }
      });
    }
    return () => { live = false; request.current?.abort(); };
  }, [tripId]);
  useEffect(() => {
    if (!showMap || !loaded || !container.current) return;
    const api = (window as unknown as { google?: { maps: MapApi } }).google?.maps;
    if (!api) return;
    const points = [...new Map([...results, ...Object.values(details)].map(p => [p.id, p])).values()];
    const map = new api.Map(container.current, { center: selected ? { lat: selected.lat, lng: selected.lng } : { lat: 36, lng: 127.8 }, zoom: selected ? 15 : 7, mapId: 'DEMO_MAP_ID', streetViewControl: false });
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
  async function search(term = query.trim()) {
    history.remember(term);
    setBusy(true); setError(''); setNotice(''); setResults([]); setSelected(undefined); setSearched(false);
    try { setResults(await lookup({ q: term })); setSearched(true); }
    catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Search failed.'); }
    finally { setBusy(false); }
  }
  const rerun = (searchState ?? localSearch).rerun;
  useEffect(() => {
    if (!rerun) return;
    void search(query.trim());
    setSearch(current => ({ ...current, rerun: undefined }));
  }, [rerun]);
  async function refresh(stop: Pick<SavedStop, 'place_id'>) {
    setBusy(true); setError('');
    try {
      const [place] = await lookup({ id: stop.place_id });
      if (!place) throw new Error('This place is no longer available from Google.');
      setDetails(current => ({ ...current, [place.id]: place })); setSelected(place);
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Could not load place.'); }
    finally { setBusy(false); }
  }
  async function addStop(placeId: string, label: string, categoryId: string, costWon: number | null = null, source_url: string | null = null) {
    const db = getSupabase();
    if (!db || !tripId || busy || !savedReady) return false;
    if (saved.some(stop => stop.place_id === placeId)) {
      setError(''); setNotice(`This place has already been added to ${tripTitle || 'your selected trip'}. Open Trips to view or edit it.`);
      return false;
    }
    const targetTrip = tripId;
    const targetTitle = tripTitle || 'your selected trip';
    setBusy(true); setError(''); setNotice('');
    try {
      // Read the latest destination, including edits by another trip member.
      const destination = await db.from('trip_destinations').select('city').eq('trip_id', targetTrip).maybeSingle();
      if (destination.error) throw new Error('Destination checks could not load. Apply 202612060008_trip_destinations.sql in Supabase, then reload.');
      let place = results.find(p => p.id === placeId) ?? details[placeId];
      if (!place && destination.data?.city) {
        try { [place] = await lookup({ id: placeId });
        } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') throw e; }
        if (place) {
          setDetails(current => ({ ...current, [placeId]: place! }));
          rememberPlaceTitle(place.id, place.name);
        }
      }
      if (currentTrip.current !== targetTrip) return false;
      const warning = destinationWarning(destination.data?.city ?? '', place);
      if (warning && !window.confirm(warning)) return false;
      const { data, error } = await db.from('google_trip_stops').insert({ trip_id: targetTrip, place_id: placeId, label, use_place_title: true, category_id: categoryId, cost_won: costWon, source_url, day: 1 }).select('id,place_id,label,day,source_url').single();
      if (error) {
        const message = error.code === '23505' ? `This place has already been added to ${targetTitle}. Open Trips to view or edit it.`
          : ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error.code) ? 'Trip saving needs the latest database setup. Run the Google places, editing, trip categories, and blog source migrations in Supabase, then reload.'
          : error.code === '42501' ? 'This trip is not accessible to your current session. Reload the page and select a trip you can access.'
          : ['23514', '23503', '23502'].includes(error.code) ? 'Check the selected category, then retry.'
          : 'Could not save this stop. Please retry. If it continues, check your connection and Supabase setup.';
        throw new Error(message);
      }
      if (currentTrip.current === targetTrip) setSaved(current => [...current, data]);
      setNotice(`Added to ${targetTitle}. Open Trips to see it in your itinerary.`);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save stop.'); return false; }
    finally { setBusy(false); }
  }
  return <section className="blog-search google-places" aria-labelledby="google-heading">
    <span className="eyebrow">{wishlistOnly ? 'KEEP YOUR GOOD FINDS' : 'TURN YOUR FINDS INTO STOPS'}</span><h2 id="google-heading">{wishlistOnly ? 'Your saved Google places' : 'Find your place'}</h2>
    {!wishlistOnly && <><p className="muted">Read a blog, then enter a place name and city here. Confirm the correct branch before adding it.</p>
    <form className="blog-form" onSubmit={e => { e.preventDefault(); void search(); }}><label htmlFor="google-query">Place name and city<input id="google-query" placeholder="Enter a place name and city" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={160} required /></label><button className="primary" disabled={busy}>Search Google places</button></form></>}
    {!wishlistOnly && sourceUrl && <p role="status">Blog source selected: <BlogSourceLink url={sourceUrl} /> <button type="button" onClick={onClearSource}>Clear selected source</button>. This link will prefill the save form; review it before saving each place.</p>}
    {busy && <p role="status">Loading places…</p>}{(!selected || wishlistOnly) && error && <p role="alert">{error}</p>}{(!selected || wishlistOnly) && notice && <p role="status">{notice}</p>}
    {showMap && (mapKey ? <><Script id="google-maps" src={`https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: mapKey, libraries: 'marker', v: 'weekly' })}`} strategy="afterInteractive" onReady={() => setLoaded(true)} onError={() => setError('The Google map could not load. You can still use the place links.')} /><div ref={container} className="google-map" role="region" aria-label="Google map of searched places" /></> : <p className="muted">Map setup: add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to enable the interactive Google map. Place search and Google Maps links work separately.</p>)}
    {searched && results.length === 0 && <p role="status">No matches. Try the Korean name or a nearby district.</p>}
    <div className="cards google-cards">{(wishlistOnly ? wishlist : results).map((item, index) => {
      const p = wishlistOnly ? details['place_id' in item ? item.place_id : item.id] : item as GooglePlace;
      const id = 'place_id' in item ? item.place_id : item.id;
      const savedItem = wishlist.find(w => w.place_id === id);
      const inTrip = saved.some(stop => stop.place_id === id);
      const title = wishlistOnly && 'label' in item ? item.label : p?.name;
      return <article className="place" key={id}>
        <div className={`place-art art-${index % 3}`} aria-hidden="true"><span>여행</span><small>{wishlistOnly ? 'SAVED PLACE' : 'GOOGLE PLACE'} · {String(index + 1).padStart(2, '0')}</small></div>
        <div className="place-body"><div className="eyebrow">{wishlistOnly ? 'Wishlist' : 'Place search'} <span>· Google Maps</span></div><h3 className="google-card-title">{title}</h3>
          {p && <><p className="local">{p.address}</p><p>{p.description || 'No description available'}</p></>}
          {!p && <p>Load current place details to see its address and description.</p>}
          <BlogSourceLink url={'source_url' in item ? item.source_url : undefined} />
          <a href={googlePlaceLink(id)} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
          {wishlistOnly && <form id={`wishlist-add-${id}`} onSubmit={event => {
            event.preventDefault();
            let cost: number | null, source: string | null;
            try { const fields = new FormData(event.currentTarget); cost = stopCostFromForm(fields); source = blogSourceUrl(fields.get('source_url')); }
            catch (e) { setError((e as Error).message); return; }
            if (p) rememberPlaceTitle(p.id, p.name);
            setSelected(undefined);
            void addStop(id, 'label' in item ? item.label : 'Saved place', wishlistCategories[id] ?? categories.find(c => c.slug === 'other')?.id ?? '', cost, source);
          }}><fieldset disabled={busy || inTrip} className="add-stop-fields"><label>Category for {title}<select aria-label={`Category for ${title}`} value={wishlistCategories[id] ?? categories.find(c => c.slug === 'other')?.id ?? ''} disabled={busy || !categories.length || inTrip} onChange={event => setWishlistCategories(current => ({ ...current, [id]: event.target.value }))}><option value="" disabled>Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></label><StopCostFields /><BlogSourceField value={'source_url' in item ? item.source_url : undefined} /></fieldset></form>}

          <div className="card-actions">
            {wishlistOnly ? <button disabled={busy} onClick={async () => {
              const db = getSupabase(); if (!db) return; setBusy(true); setError('');
              try { const { error } = await db.from('google_wishlist_items').delete().eq('id', item.id); if (error) throw error; setWishlist(current => current.filter(w => w.id !== item.id)); setNotice('Removed from wishlist.'); }
              catch { setError('Could not remove this saved place. Please retry.'); } finally { setBusy(false); }
            }}>Remove {title}</button> : <button disabled={busy || !wishlistReady || !!savedItem} onClick={() => { choose(p, 'wishlist'); }}>{savedItem ? '♥ Saved' : '♡ Save'}</button>}
            {wishlistOnly ? <button type="submit" form={`wishlist-add-${id}`} disabled={busy || !tripId || !savedReady || !categories.length || inTrip || saved.length >= 100}>{inTrip ? '✓ Added to trip' : '+ Add to trip'}</button> : <button disabled={busy} onClick={() => { choose(p, 'trip'); }}>{inTrip ? '✓ Added to trip' : '+ Add to trip'}</button>}
          </div>
          {wishlistOnly && <button className="text-button" disabled={busy} onClick={() => { setAction('trip'); void refresh({ place_id: id }); }}>Load place details</button>}
        </div>
      </article>;
    })}</div>
    {wishlistOnly && !tripId && <p>Create or open a trip in Trips, then return here to add your saved places.</p>}
    {wishlistOnly && categoriesError && <p role="alert">Categories could not load. Reload to try again.</p>}
    {wishlistOnly && wishlistReady && !wishlist.length && <p>No Google places saved yet. Save a place from Discover to start your collection.</p>}
    <p className="muted">Google Maps · <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Privacy</a> · <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">Terms</a></p>
    {selected && <div ref={selectionPanel} tabIndex={-1} className="panel" role="region" aria-label={action === 'wishlist' ? 'Save selected place to wishlist' : 'Add selected place to trip'}><h3>Selected: {selected.name}</h3><p className="muted">{selected.address}</p>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{action === 'trip' && tripId && <p>Adding to <strong>{tripTitle || 'your selected trip'}</strong>. Choose a category, then confirm below. The place title will be used automatically. Your itinerary will assign the day automatically.</p>}{action === 'wishlist' ? <form onSubmit={async e => {
      e.preventDefault(); const form = e.currentTarget; const label = String(new FormData(form).get('label') ?? '').trim();
      const db = getSupabase(); if (!db || !label) return; setBusy(true); setError(''); setNotice('');
      try {
        const source_url = blogSourceUrl(new FormData(form).get('source_url'));
        const { data, error } = await db.from('google_wishlist_items').insert({ place_id: selected.id, label, source_url }).select('id,place_id,label,source_url').single();
        if (error) throw new Error(error.code === '23505' ? 'This place is already in your wishlist.' : 'Could not save this place. Apply the Google wishlist and blog source migrations, then retry.');
        setWishlist(current => [...current, data]); setDetails(current => ({ ...current, [selected.id]: selected })); setNotice('Place saved to your wishlist.'); setSelected(undefined);
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not save place.'); } finally { setBusy(false); }
    }}><label>Your wishlist name<input name="label" placeholder="Give this find your own name" required pattern=".*\S.*" maxLength={120} /></label><BlogSourceField key={`${selected.id}:${selectionVersion}:${selectedSource ?? ''}`} value={selectedSource} /><button className="primary" disabled={busy || !wishlistReady}>Save to wishlist</button></form> : tripId ? <form onSubmit={async e => {
      e.preventDefault(); const form = e.currentTarget;
      const categoryId = String(new FormData(form).get('category_id') ?? '');
      let cost: number | null, source: string | null;
      try { const fields = new FormData(form); cost = stopCostFromForm(fields); source = blogSourceUrl(fields.get('source_url')); }
      catch (e) { setError((e as Error).message); return; }
      if (await addStop(selected.id, 'Saved place', categoryId, cost, source)) { form.reset(); setSelectionVersion(v => v + 1); }
    }}><label>Category<select name="category_id" key={`${selected.id}:${categories.find(c => c.slug === 'other')?.id ?? ''}`} defaultValue={categories.find(c => c.slug === 'other')?.id ?? ''} required><option value="" disabled>Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select></label>{categoriesError && <p role="alert">Categories could not load. Reload to try again.</p>}<StopCostFields key={`${selected.id}:${selectionVersion}`} /><BlogSourceField key={`${selected.id}:${selectionVersion}:${selectedSource ?? ''}`} value={selectedSource} /><button className="primary" disabled={busy || !savedReady || !categories.length || saved.length >= 100}>Add Google stop to trip</button></form> : <p>Create or open a trip in Trips to save this place.</p>}</div>}

  </section>;
}
