'use client';
import { useEffect, useRef, useState } from 'react';
import SavedPlaceItinerary from '../components/saved-place-itinerary';
import BlogSearch, { emptyBlogSearch } from '../components/blog-search';
import GooglePlaces, { emptyPlaceSearch } from '../components/google-places';
import { connectCloud, persistCloud, type CloudState, type Store } from '../lib/cloud-store';
import { clock, dateFor, generate, paceConfig, places, type Place, type Schedule, type Trip } from '../lib/planner';

const empty: Store = { username: '', wishlist: [], trips: [] };
const key = 'sori-demo-v1';
export default function Home() {
  const [data, setData] = useState<Store>(empty);
  const [ready, setReady] = useState(false);
  const [cloud, setCloud] = useState<CloudState | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [legacy, setLegacy] = useState<Store | null>(null);
  const inFlight = useRef(false);
  const initialized = useRef(false);
  const connectedMode = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const [storageError, setStorageError] = useState('');
  const [view, setView] = useState('Discover');
  const [blogSearch, setBlogSearch] = useState(emptyBlogSearch);
  const [placeSearch, setPlaceSearch] = useState(emptyPlaceSearch);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [active, setActive] = useState('');
  const [detail, setDetail] = useState<Place>();
  const [preview, setPreview] = useState<{ tripId: string; schedule: Schedule }>();
  const [message, setMessage] = useState('');
  const usernameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (detail && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal(); }, [detail]);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    void initialize();
  }, []);
  async function initialize() {
    setConnectionError(''); setReady(false);
    let local: Store | null = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const saved = JSON.parse(raw);
        if (typeof saved.username === 'string' && Array.isArray(saved.wishlist) && Array.isArray(saved.trips)) local = saved;
        else setStorageError('Saved browser data could not be loaded.');
      }
    } catch { setStorageError('Browser storage is unavailable or saved data could not be loaded.'); }
    try {
      const remote = await connectCloud();
      if (remote) {
        setCloud(remote); setData(remote.state);
        if (!remote.state.username && local?.username) setLegacy(local);
      } else if (local) setData(local);
    } catch (error) { setConnectionError(error instanceof Error ? error.message : 'Cloud connection failed.'); }
    finally { setReady(true); }
  }
  async function save(next: Store) {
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
    let schedule = trip.schedule ? { ...trip.schedule, review: review || trip.schedule.review } : undefined;
    if (schedule) {
      const overflow = schedule.stops.filter(s => s.day > trip.days);
      schedule = { ...schedule, stops: schedule.stops.filter(s => s.day <= trip.days), unscheduled: [...schedule.unscheduled, ...overflow.map(s => ({ placeId: s.placeId, reason: 'Outside the updated trip length.' }))] };
      const accounted = new Set([...schedule.stops, ...schedule.unscheduled].map(s => s.placeId));
      schedule.unscheduled = [...schedule.unscheduled, ...trip.selected.filter(id => !accounted.has(id)).map(placeId => ({ placeId, reason: 'Added after the last itinerary. Generate a new preview.' }))];
    }
    const ok = await save({ ...data, trips: data.trips.map(t => t.id === trip.id ? { ...trip, schedule } : t) });
    if (ok) setPreview(undefined);
    return ok;
  }
  const trip = data.trips.find(t => t.id === active) ?? data.trips[0];
  function wishlist(id: string) { save({ ...data, wishlist: data.wishlist.includes(id) ? data.wishlist.filter(x => x !== id) : [...data.wishlist, id] }); }
  async function add(id: string) {
    if (!trip) { setView('Trips'); setMessage('Create a trip first, then add your places.'); return; }
    if (trip.selected.includes(id)) { setMessage(`Already in ${trip.title}.`); return; }
    if (await updateTrip({ ...trip, selected: [...trip.selected, id] })) setMessage(`Added to ${trip.title}.`);
  }
  function removePlace(id: string) {
    if (!trip) return;
    if (trip.schedule?.stops.some(s => s.placeId === id) && !confirm('Remove this place and its scheduled stop?')) return;
    updateTrip({ ...trip, selected: trip.selected.filter(x => x !== id), schedule: trip.schedule ? { ...trip.schedule, stops: trip.schedule.stops.filter(s => s.placeId !== id), unscheduled: trip.schedule.unscheduled.filter(s => s.placeId !== id) } : undefined });
  }
  function cards(items: Place[]) { return items.length ? <div className="cards">{items.map(p => <article className="place" key={p.id}>
    <div className={`place-art art-${places.indexOf(p) % 3}`} aria-hidden="true"><span>{p.local.slice(0, 2)}</span><small>SAMPLE · {String(places.indexOf(p) + 1).padStart(2, '0')}</small></div>
    <div className="place-body"><div className="eyebrow">{p.category} <span>· Sample place</span></div><button className="title-button" onClick={() => setDetail(p)}>{p.name}</button><p lang="ko" className="local">{p.local}</p><p>{p.summary}</p><div className="card-actions"><button onClick={() => wishlist(p.id)} aria-pressed={data.wishlist.includes(p.id)}>{data.wishlist.includes(p.id) ? '♥ Saved' : '♡ Save'}</button><button onClick={() => add(p.id)}>+ Add to trip</button></div></div>
  </article>)}</div> : <div className="empty"><h3>Nothing here just yet</h3><p>{view === 'Wishlist' ? 'Save a few places from Discover to start your collection.' : 'Try a different search or category.'}</p><button onClick={() => { setView('Discover'); setQuery(''); setCategory('All'); }}>Explore places</button></div>; }
  if (!ready) return <main className="loading" role="status">Getting things ready…</main>;
  if (connectionError) return <main className="welcome"><h1>Let’s get connected</h1><p role="alert">{connectionError}</p><button onClick={() => void initialize()}>Retry connection</button><p className="muted">Your existing browser demo data has been kept.</p></main>;
  if (!data.username) return <main className="welcome"><a className="brand" href="/">Bom Voyage<span>봄</span></a><div className="welcome-card"><span className="eyebrow">YOUR NEXT CHAPTER, KOREA</span><h1>Good trips start<br />with a little curiosity.</h1><p>Collect places you love. Make a plan that feels like you.</p><form onSubmit={async e => { e.preventDefault(); const value = String(new FormData(e.currentTarget).get('username') ?? '').trim(); if (value) await save({ ...data, username: value }); }}><label htmlFor="username">What should we call you?</label><input ref={usernameRef} defaultValue={legacy?.username ?? ''} id="username" name="username" placeholder="Enter a username" minLength={3} maxLength={30} pattern="[A-Za-z0-9_]{3,30}" title="3–30 letters, numbers, or underscores" required autoComplete="nickname" /><button className="primary" disabled={saving}>{saving ? 'Connecting…' : 'Start exploring'} <span>↗</span></button></form>{storageError && <p role="alert">{storageError}</p>}{legacy && <button disabled={saving} onClick={() => { if (usernameRef.current?.reportValidity()) void save({ ...legacy, username: usernameRef.current.value.trim() }); }}>Import my browser demo</button>}<small>No password needed. Use 3–30 letters, numbers, or underscores. {connectedMode ? 'Your collection is private and saved in Supabase. This browser holds your session; clearing browser data can lose access. A username alone cannot restore it.' : 'Your collection stays in this browser. Clearing browser data removes access.'}</small></div></main>;
  const filtered = places.filter(p => (category === 'All' || p.category === category) && `${p.name} ${p.local} ${p.summary}`.toLowerCase().includes(query.toLowerCase()));
  const shownSchedule = preview && preview.tripId === trip?.id ? preview.schedule : trip?.schedule;
  return <fieldset className="app-shell" disabled={saving}><header><a className="brand" href="/">Bom Voyage<span>봄</span></a><nav aria-label="Main navigation">{['Discover', 'Wishlist', 'Trips'].map(v => <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => { setView(v); setMessage(''); }}>{v}{v === 'Wishlist' && data.wishlist.length > 0 && <small>{data.wishlist.length}</small>}</button>)}</nav><div className="profile"><span className="avatar">{data.username[0].toUpperCase()}</span><span>{data.username}</span></div></header>
  <div className="demo-bar">A first look at Bom Voyage <span>·</span> Sample places · {cloud ? (saving ? 'Saving…' : 'Saved to your private account') : 'Saved on this browser'} · No live AI</div>
  <main><div role="status" aria-live="polite">{message && <div className="notice">{message}<button aria-label="Dismiss message" onClick={() => setMessage('')}>×</button></div>}{storageError && <p className="notice" role="alert">{storageError} <button onClick={() => window.location.reload()}>Reload cloud data</button></p>}</div>
  {view === 'Discover' && <><section className="hero"><div><div className="eyebrow">GO BEYOND YOUR SAVED SCREENSHOTS</div><h1>A place for your<br /><em>next adventure.</em></h1><p>Find a little inspiration. Save what speaks to you.<br />Let your next trip take shape, one place at a time.</p></div><div className="city-mark" aria-hidden="true"><span>여행</span><small>YOUR NEXT ADVENTURE<br />ONE PLACE AT A TIME</small></div></section><BlogSearch state={blogSearch} onChange={setBlogSearch} />{trip ? <label>Add places to<select value={trip.id} onChange={e => setActive(e.target.value)}>{data.trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label> : <p className="muted">Create a trip to save places. <button onClick={() => setView('Trips')}>Create a trip</button></p>}<GooglePlaces tripId={trip?.id} tripTitle={trip?.title} days={trip?.days ?? 3} searchState={placeSearch} onSearchChange={setPlaceSearch} /><section aria-label="Discover places"><div className="section-title"><div><span className="eyebrow">START EXPLORING</span><h2>A little travel inspiration</h2></div><span className="pill">Sample collection ↗</span></div><div className="filters"><label className="search"><span className="sr-only">Search sample places</span><input placeholder="Search places, food, or a little inspiration…" value={query} onChange={e => setQuery(e.target.value)} /></label><div className="chips" aria-label="Categories">{['All', 'Culture', 'Food', 'Outdoors', 'History', 'Art'].map(c => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div></div><p className="muted">{filtered.length} sample places · Curated demo catalog, separate from live blog results.</p>{cards(filtered)}</section></>}
  {view === 'Wishlist' && <><section className="page-intro"><span className="eyebrow">KEEP THE GOOD FINDS CLOSE</span><h1>Your wishlist</h1><p>A few places for your someday, or your next trip.</p></section>{trip && <label>Add saved places to<select value={trip.id} onChange={e => setActive(e.target.value)}>{data.trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>}<GooglePlaces tripId={trip?.id} tripTitle={trip?.title} days={trip?.days ?? 3} showMap={false} wishlistOnly />{cards(places.filter(p => data.wishlist.includes(p.id)))}</>}
  {view === 'Trips' && <><section className="page-intro"><span className="eyebrow">ROOM FOR A LITTLE WANDERING</span><h1>Your trips</h1><p>Turn your favorite places into a day worth looking forward to.</p></section><div className="trip-layout"><aside className="panel"><h2>Your plans</h2><div className="trip-list">{data.trips.map(t => <button aria-pressed={trip?.id === t.id} key={t.id} onClick={() => { setActive(t.id); setPreview(undefined); }}>{t.title}<small>{t.days} {t.days === 1 ? 'day' : 'days'}</small></button>)}</div><form onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const title = String(new FormData(e.currentTarget).get('title')).trim(); if (!title) return; const next: Trip = { id: crypto.randomUUID(), title, days: 3, start: '', pace: 'Balanced', selected: [] }; if (await save({ ...data, trips: [...data.trips, next] })) { setActive(next.id); setPreview(undefined); form.reset(); } }}><label htmlFor="trip-title">New trip</label><input id="trip-title" name="title" maxLength={80} placeholder="My next adventure" required /><button className="primary">+ Create trip</button></form><p className="muted">Sharing and invitations will arrive with connected accounts.</p></aside><section className="panel trip-content">{!trip ? <div className="empty"><h2>Your next trip starts here</h2><p>Create a trip, then add places from Discover or your wishlist.</p></div> : <><div className="section-title"><h2>{trip.title}</h2><button className="text-button" onClick={async () => { if (confirm(`Delete ${trip.title}? Your wishlist will be kept.`)) { if (await save({ ...data, trips: data.trips.filter(t => t.id !== trip.id) })) setPreview(undefined); } }}>Delete trip</button></div><div className="settings"><label>Days<input type="number" min={1} max={14} value={trip.days} onChange={e => { const days = Number(e.target.value); if (Number.isInteger(days) && days >= 1 && days <= 14) updateTrip({ ...trip, days }); }} /></label><label>Start date (optional)<input type="date" value={trip.start} onChange={e => updateTrip({ ...trip, start: e.target.value })} /></label><label>Pace<select value={trip.pace} onChange={e => updateTrip({ ...trip, pace: e.target.value as Trip['pace'] })}>{Object.keys(paceConfig).map(p => <option key={p}>{p}</option>)}</select></label></div>{trip.start && <p className="muted">{trip.start} — {dateFor(trip.start, trip.days - 1)} · Asia/Seoul</p>}<SavedPlaceItinerary key={trip.id} trip={trip} /><h3>Selected sample places <span className="count">{trip.selected.length}</span></h3>{!trip.selected.length && <p className="muted">Add places from Discover to start planning.</p>}<ul className="selected-list">{trip.selected.map(id => <li key={id}><span>{places.find(p => p.id === id)?.name}</span><button onClick={() => removePlace(id)} aria-label={`Remove ${places.find(p => p.id === id)?.name}`}>×</button></li>)}</ul><button className="primary" disabled={!trip.selected.length} onClick={() => setPreview({ tripId: trip.id, schedule: generate(trip) })}>Create itinerary preview ↗</button><p className="muted">Basic scheduler · 09:00–18:00 · Walking estimates only. No API calls.</p>
  {shownSchedule && <div className="schedule"><div className="section-title"><h3>{preview?.tripId === trip.id ? 'Itinerary preview' : 'Saved itinerary'}</h3>{preview?.tripId === trip.id && <button className="primary" onClick={async () => { if (await updateTrip({ ...trip, schedule: preview.schedule }, false)) setMessage('Itinerary saved.'); }}>Save itinerary</button>}</div>{shownSchedule.review && <p className="notice">Your planning inputs changed. Review this schedule or generate a new preview.</p>}<p className="muted">Travel uses a fixed 20-minute placeholder between stops, not distance-based routing. Opening hours not verified. First stop is the starting point.</p>{Array.from({ length: trip.days }, (_, d) => { let time = 540; return <section className="day" key={d}><h4>Day {d + 1} {trip.start && <span>{dateFor(trip.start, d)}</span>}</h4>{!shownSchedule.stops.some(s => s.day === d + 1) && <p className="muted">An open day. Leave a little room to explore.</p>}{shownSchedule.stops.filter(s => s.day === d + 1).map((s, i) => { if (i) time += 20 + paceConfig[trip.pace].buffer; const start = time; time += s.duration; return <div className="stop" key={s.placeId}><time>{clock(start)}</time><div><strong>{places.find(p => p.id === s.placeId)?.name}</strong><small>{s.duration} min visit {i > 0 && '· ~20 min walk (placeholder)'} · {clock(start + s.duration)} finish</small></div>{!preview && <button aria-label="Remove from schedule" onClick={() => updateTrip({ ...trip, schedule: { ...shownSchedule, stops: shownSchedule.stops.filter(x => x.placeId !== s.placeId), unscheduled: [...shownSchedule.unscheduled, { placeId: s.placeId, reason: 'Removed from schedule.' }] } })}>×</button>}</div>; })}</section>; })}{shownSchedule.unscheduled.length > 0 && <section className="day"><h4>Unscheduled</h4>{shownSchedule.unscheduled.map(s => <p key={s.placeId}><strong>{places.find(p => p.id === s.placeId)?.name}</strong> · {s.reason}</p>)}</section>}</div>}</>}</section></div></>}
  </main><footer><span className="brand">Bom Voyage<span>봄</span></span><p>Turn inspiration into your next adventure.</p><small>Korea travel planner · Class project demo</small></footer>
  {detail && <div className="modal-backdrop" onClick={() => setDetail(undefined)}><dialog ref={dialogRef} onCancel={() => setDetail(undefined)} aria-labelledby="detail-title" className="detail" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setDetail(undefined); }}><button autoFocus className="close" aria-label="Close place details" onClick={() => setDetail(undefined)}>×</button><span className="eyebrow">{detail.category} · Sample place</span><h2 id="detail-title">{detail.name}</h2><p lang="ko">{detail.local}</p><p>{detail.summary}</p><p className="muted">Sample place data, not a live blog recommendation. Coordinates and visit durations are illustrative. Opening hours not verified.</p><a href={`https://map.kakao.com/link/map/${encodeURIComponent(detail.local)},${detail.lat},${detail.lng}`} target="_blank" rel="noreferrer">Open in Kakao Map ↗</a><div className="card-actions"><button onClick={() => wishlist(detail.id)}>{data.wishlist.includes(detail.id) ? '♥ Saved' : '♡ Save place'}</button><button onClick={() => { add(detail.id); setDetail(undefined); }}>+ Add to trip</button></div></dialog></div>}
  </fieldset>;
}
