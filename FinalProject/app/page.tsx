'use client';
import { useEffect, useRef, useState } from 'react';
import TripDestination from '../components/trip-destination';
import SavedPlaceItinerary from '../components/saved-place-itinerary';
import Account from '../components/account';
import RecentSearches, { useRecentSearches } from '../components/recent-searches';
import ProfileMenu from '../components/profile-menu';
import TripSharingPanel, { InvitationInbox } from '../components/trip-sharing';
import { sharingRpc, type SharingState } from '../lib/sharing';
import { useTripDayPaces } from '../lib/trip-day-paces';
import { getSupabase } from '../lib/supabase';
import type { User } from '@supabase/supabase-js';
import TripCalendar from '../components/trip-calendar';
import Today from '../components/today';
import BlogSearch, { emptyBlogSearch } from '../components/blog-search';
import GooglePlaces, { emptyPlaceSearch } from '../components/google-places';
import { connectCloud, persistCloud, stripDemoPlaces, type CloudState, type Store } from '../lib/cloud-store';
import { dateFor, type Trip } from '../lib/planner';

const empty: Store = { username: '', wishlist: [], trips: [] };
const key = 'sori-demo-v1';
export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [sharing, setSharing] = useState<SharingState>({ sharedTrips: [], invitations: [] });
  const [sharingError, setSharingError] = useState('');
  const [sharingVersion, setSharingVersion] = useState(0);
  const [data, setData] = useState<Store>(empty);
  const [ready, setReady] = useState(false);
  const [cloud, setCloud] = useState<CloudState | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [legacy, setLegacy] = useState<Store | null>(null);
  const inFlight = useRef(false);
  const initialized = useRef(false);
  const identity = useRef<string | null>(null);
  const connectedMode = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const [storageError, setStorageError] = useState('');
  const [view, setView] = useState('Discover');
  const [blogSearch, setBlogSearch] = useState(emptyBlogSearch);
  const recentBlogs = useRecentSearches('blogs', user?.id);
  const recentPlaces = useRecentSearches('places', user?.id);
  const [blogSource, setBlogSource] = useState('');
  const [placeSearch, setPlaceSearch] = useState(emptyPlaceSearch);
  const [active, setActive] = useState('');
  const [message, setMessage] = useState('');
  const usernameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      void initialize();
    }
    const db = getSupabase();
    const subscription = db?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && identity.current && session?.user.id !== identity.current) window.location.reload();
      if (event === 'USER_UPDATED') setUser(session?.user ?? null);
      if (event === 'SIGNED_OUT') window.location.reload();
      if (event === 'PASSWORD_RECOVERY') setView('Account');
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, []);
  async function initialize() {
    setConnectionError(''); setReady(false);
    let local: Store | null = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const saved = JSON.parse(raw);
        if (typeof saved.username === 'string' && Array.isArray(saved.wishlist) && Array.isArray(saved.trips)) local = stripDemoPlaces(saved);
        else setStorageError('Saved browser data could not be loaded.');
      }
    } catch { setStorageError('Browser storage is unavailable or saved data could not be loaded.'); }
    try {
      const session = await getSupabase()?.auth.getSession();
      setUser(session?.data.session?.user ?? null);
      identity.current = session?.data.session?.user.id ?? null;
      if (new URLSearchParams(window.location.search).has('account')) setView('Account');
      const remote = await connectCloud();
      if (remote) {
        setCloud(remote); setData(remote.state);
        try { await refreshSharing(); } catch (e) { setSharingError((e as Error).message); }
        if (!remote.state.username && local?.username) setLegacy(local);
      } else if (local && !connectedMode) setData(local);
    } catch (error) { setConnectionError(error instanceof Error ? error.message : 'Cloud connection failed.'); }
    finally { setReady(true); }
  }
  async function refreshSharing() {
    const [next, owned] = await Promise.all([sharingRpc<SharingState>('get_sharing_state'), connectCloud()]);
    if (owned) { setCloud(owned); setData(owned.state); }
    setSharing(next); setSharingError(''); setSharingVersion(v => v + 1);
  }
  async function save(next: Store) {
    next = stripDemoPlaces(next);
    if (inFlight.current || (connectedMode && !cloud)) return false;
    inFlight.current = true; setSaving(true); setStorageError('');
    try {
      if (cloud) {
        const saved = await persistCloud(next, cloud);
        setCloud(saved); setData(saved.state); setLegacy(null);
      } else {
        localStorage.setItem(key, JSON.stringify(next)); setData(next);
      }
      return true;
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : 'Changes could not be saved. Please retry.');
      return false;
    } finally { inFlight.current = false; setSaving(false); }
  }
  async function updateTrip(trip: Trip, review = true) {
    if (trip.access === 'editor') {
      if (inFlight.current) return false;
      inFlight.current = true; setSaving(true);
      try {
        await sharingRpc('save_shared_trip', { target_trip: trip.id, settings: { title: trip.title, days: trip.days, start: trip.start, pace: trip.pace }, expected_revision: trip.revision, save_preview: !review });
        await refreshSharing(); return true;
      } catch (e) { setStorageError((e as Error).message); return false; }
      finally { inFlight.current = false; setSaving(false); }
    }
    let schedule = trip.schedule ? { ...trip.schedule, review: review || trip.schedule.review } : undefined;
    if (schedule) {
      const overflow = schedule.stops.filter(s => s.day > trip.days);
      schedule = { ...schedule, stops: schedule.stops.filter(s => s.day <= trip.days), unscheduled: [...schedule.unscheduled, ...overflow.map(s => ({ placeId: s.placeId, reason: 'Outside the updated trip length.' }))] };
      const accounted = new Set([...schedule.stops, ...schedule.unscheduled].map(s => s.placeId));
      schedule.unscheduled = [...schedule.unscheduled, ...trip.selected.filter(id => !accounted.has(id)).map(placeId => ({ placeId, reason: 'Added after the last itinerary. Generate a new preview.' }))];
    }
    const ok = await save({ ...data, trips: data.trips.map(t => t.id === trip.id ? { ...trip, schedule } : t) });
    return ok;
  }
  const dayPaces = useTripDayPaces([...data.trips, ...sharing.sharedTrips], sharingVersion);
  const availableTrips = dayPaces.trips;
  const trip = availableTrips.find(t => t.id === active) ?? availableTrips[0];
  if (!ready) return <main className="loading" role="status">Getting things ready…</main>;
  if (connectionError) return <main className="welcome"><h1>Let’s get connected</h1><p role="alert">{connectionError}</p><button onClick={() => void initialize()}>Retry connection</button><p className="muted">Your existing browser data has been kept.</p></main>;
  if (connectedMode && !user) return <main className="welcome"><a className="brand" href="/">Bom Voyage<span>봄</span></a><Account onSuccess={() => window.location.reload()} /></main>;
  if (!data.username) return <main className="welcome"><a className="brand" href="/">Bom Voyage<span>봄</span></a><div className="welcome-card"><span className="eyebrow">YOUR NEXT CHAPTER, KOREA</span><h1>Good trips start<br />with a little curiosity.</h1><p>Collect places you love. Make a plan that feels like you.</p><form onSubmit={async e => { e.preventDefault(); const value = String(new FormData(e.currentTarget).get('username') ?? '').trim(); if (value) await save({ ...data, username: value }); }}><label htmlFor="username">What should we call you?</label><input ref={usernameRef} defaultValue={legacy?.username ?? ''} id="username" name="username" placeholder="Enter a username" minLength={3} maxLength={30} pattern="[A-Za-z0-9_]{3,30}" title="3–30 letters, numbers, or underscores" required autoComplete="nickname" /><button className="primary" disabled={saving}>{saving ? 'Connecting…' : 'Start exploring'} <span>↗</span></button></form>{storageError && <p role="alert">{storageError}</p>}{legacy && <button disabled={saving} onClick={() => { if (usernameRef.current?.reportValidity()) void save({ ...legacy, username: usernameRef.current.value.trim() }); }}>Import my browser trips</button>}<small>Use 3–30 letters, numbers, or underscores. Your username is how friends invite you to trips.</small></div></main>;
  return <fieldset className="app-shell" disabled={saving}><header><a className="brand" href="/">Bom Voyage<span>봄</span></a><nav aria-label="Main navigation">{['Discover', 'Wishlist', 'Trips', 'Today'].map(v => <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => { setView(v); setMessage(''); if ((v === 'Trips' || v === 'Today') && cloud) void refreshSharing().catch(e => setSharingError(e.message)); }}>{v}</button>)}</nav>{user ? <ProfileMenu username={data.username} user={user} onRecentSearches={() => { recentBlogs.refresh(); recentPlaces.refresh(); setView('History'); setMessage(''); }} onAccount={() => { setView('Account'); setMessage(''); }} /> : <button className="profile profile-trigger" onClick={() => { recentBlogs.refresh(); recentPlaces.refresh(); setView('History'); }} aria-label={`Recent searches for ${data.username}`}><span className="avatar" aria-hidden="true">{data.username[0].toUpperCase()}</span><span>{data.username}</span></button>}</header>
  <div className="demo-bar">Bom Voyage <span>·</span> {cloud ? (saving ? 'Saving…' : 'Saved to your account') : 'Saved on this browser'} · No live AI</div>
  <main><div role="status" aria-live="polite">{message && <div className="notice">{message}<button aria-label="Dismiss message" onClick={() => setMessage('')}>×</button></div>}{storageError && <p className="notice" role="alert">{storageError} <button onClick={() => window.location.reload()}>Reload cloud data</button></p>}</div>
  {view === 'Discover' && <><section className="hero"><div><div className="eyebrow">GO BEYOND YOUR SAVED SCREENSHOTS</div><h1>A place for your<br /><em>next adventure.</em></h1><p>Find a little inspiration. Save what speaks to you.<br />Let your next trip take shape, one place at a time.</p></div><div className="city-mark" aria-hidden="true"><span>여행</span><small>YOUR NEXT ADVENTURE<br />ONE PLACE AT A TIME</small></div></section><BlogSearch onChooseSource={url => { setBlogSource(url); document.getElementById('google-heading')?.scrollIntoView({ block: 'start' }); }} userId={user?.id} state={blogSearch} onChange={setBlogSearch} />{trip ? <label>Add places to<select value={trip.id} onChange={e => setActive(e.target.value)}>{availableTrips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label> : <p className="muted">Create a trip to save places. <button onClick={() => setView('Trips')}>Create a trip</button></p>}<GooglePlaces sourceUrl={blogSource || undefined} onClearSource={() => setBlogSource('')} userId={user?.id} tripId={trip?.id} tripTitle={trip?.title} days={trip?.days ?? 3} searchState={placeSearch} onSearchChange={setPlaceSearch} /></>}
  {view === 'Wishlist' && <><section className="page-intro"><span className="eyebrow">KEEP THE GOOD FINDS CLOSE</span><h1>Your wishlist</h1><p>A few places for your someday, or your next trip.</p></section>{trip && <label>Add saved places to<select value={trip.id} onChange={e => setActive(e.target.value)}>{availableTrips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}<GooglePlaces userId={user?.id} tripId={trip?.id} tripTitle={trip?.title} days={trip?.days ?? 3} showMap={false} wishlistOnly /></>}
  {view === 'Trips' && <><section className="page-intro"><span className="eyebrow">ROOM FOR A LITTLE WANDERING</span><h1>Your trips</h1><p>Turn your favorite places into a day worth looking forward to.</p></section>{cloud && <InvitationInbox invitations={sharing.invitations} refresh={refreshSharing} />}{sharingError && <p role="alert">{sharingError}</p>}<TripCalendar trips={availableTrips} activeId={trip?.id} onSelect={setActive} /><div className="trip-layout"><aside className="panel"><h2>Your plans</h2><div className="trip-list">{availableTrips.map(t => <button aria-pressed={trip?.id === t.id} key={t.id} onClick={() => { setActive(t.id);  }}>{t.title}<small>{t.days} {t.days === 1 ? 'day' : 'days'}</small></button>)}</div><form onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const title = String(new FormData(e.currentTarget).get('title')).trim(); if (!title) return; const next: Trip = { id: crypto.randomUUID(), title, days: 3, start: '', pace: 'Balanced', selected: [] }; if (await save({ ...data, trips: [...data.trips, next] })) { setActive(next.id);  form.reset(); } }}><label htmlFor="trip-title">New trip</label><input id="trip-title" name="title" maxLength={80} placeholder="My next adventure" required /><button className="primary">+ Create trip</button></form></aside><section className="panel trip-content">{!trip ? <div className="empty"><h2>Your next trip starts here</h2><p>Create a trip, then add places from Discover or your wishlist.</p></div> : <><div className="section-title"><h2>{trip.title}</h2>{!trip.access && <button className="text-button" onClick={async () => { if (confirm(`Delete ${trip.title}? Your wishlist will be kept.`)) { await save({ ...data, trips: data.trips.filter(t => t.id !== trip.id) });  } }}>Delete trip</button>}</div>{trip.access && <p className="muted">Shared by {trip.ownerName} · You can edit this trip</p>}<div className="settings"><label>Days<input type="number" min={1} max={14} value={trip.days} onChange={e => { const days = Number(e.target.value); if (Number.isInteger(days) && days >= 1 && days <= 14) updateTrip({ ...trip, days }); }} /></label><label>Start date (optional)<input type="date" value={trip.start} onChange={e => updateTrip({ ...trip, start: e.target.value })} /></label></div>{trip.start && <p className="muted">{trip.start} — {dateFor(trip.start, trip.days - 1)} · Asia/Seoul</p>}<TripDestination key={`destination:${trip.id}:${sharingVersion}`} tripId={trip.id} />{dayPaces.error ? <p role="alert">{dayPaces.error}</p> : !dayPaces.ready ? <p role="status">Loading daily pace settings…</p> : <SavedPlaceItinerary onDayPace={async (day, pace) => {
      if (cloud) await dayPaces.save(trip, day, pace);
      else if (!await updateTrip({ ...trip, dayPaces: { ...trip.dayPaces, [String(day)]: pace } })) throw new Error('Daily pace could not save. Your previous settings have been kept.');
    }} key={`${trip.id}:${sharingVersion}`} trip={trip} onSave={async schedule => { const ok = await updateTrip({ ...trip, schedule }, false); if (ok) setMessage('Itinerary saved.'); return ok; }} />}{cloud && <TripSharingPanel key={trip.id} trip={trip} refresh={refreshSharing} />}</>}</section></div></>}
  {view === 'Today' && (dayPaces.error ? <p role="alert">{dayPaces.error}</p> : !dayPaces.ready ? <p role="status">Loading daily pace settings…</p> : <Today trips={availableTrips} onRefresh={cloud ? refreshSharing : undefined} onOpenTrip={id => { if (id) setActive(id); setView('Trips'); }} />)}
  {view === 'History' && <section aria-label="Recent searches"><div className="page-intro"><h1>Recent searches</h1><p>Your last 10 blog searches and place searches, saved on this browser for your account.</p></div><RecentSearches title="Blog searches" history={recentBlogs} busy={false} onSearch={query => { setBlogSearch(current => ({ ...current, query, rerun: crypto.randomUUID() })); setView('Discover'); }} /><RecentSearches title="Place searches" history={recentPlaces} busy={false} onSearch={query => { setPlaceSearch(current => ({ ...current, query, rerun: crypto.randomUUID() })); setView('Discover'); }} /></section>}
  {view === 'Account' && <Account user={user} onSuccess={() => window.location.reload()} />}
  </main><footer><span className="brand">Bom Voyage<span>봄</span></span><p>Turn inspiration into your next adventure.</p><small>Korea travel planner · Class project demo</small></footer>
  </fieldset>;
}
