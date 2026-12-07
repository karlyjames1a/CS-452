'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
export default function TripDestination({ tripId }: { tripId: string }) {
  const [city, setCity] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let live = true;
    const db = getSupabase();
    if (!db) { setMessage('Connect your account to save a destination.'); return; }
    void db.from('trip_destinations').select('city').eq('trip_id', tripId).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      if (error) setMessage('Destination could not load. Apply 202612060008_trip_destinations.sql in Supabase, then reload.');
      else { setCity(data?.city ?? ''); setReady(true); }
    });
    return () => { live = false; };
  }, [tripId]);
  return <form className="trip-destination" aria-label="Trip destination" onSubmit={async e => {
    e.preventDefault();
    const db = getSupabase(); if (!db || !ready || busy) return;
    const value = city.trim();
    if (!value || value.length > 80) return;
    setBusy(true); setMessage('');
    try {
      let result = await db.from('trip_destinations').update({ city: value }).eq('trip_id', tripId).select('city').maybeSingle();
      if (!result.error && !result.data) {
        result = await db.from('trip_destinations').insert({ trip_id: tripId, city: value }).select('city').single();
        if (result.error?.code === '23505') result = await db.from('trip_destinations').update({ city: value }).eq('trip_id', tripId).select('city').single();
      }
      if (result.error || !result.data) throw new Error('save failed');
      setCity(result.data.city); setMessage('Destination saved. New place additions will be checked against this city.');
    } catch { setMessage('Destination could not save. Your previously saved destination has been kept. Try again.'); }
    finally { setBusy(false); }
  }}>
    <label>Destination city<input name="destination" placeholder="e.g. Jeonju or 전주" value={city} onChange={e => setCity(e.target.value)} maxLength={80} required disabled={!ready || busy} /></label>
    <button disabled={!ready || busy}>{busy ? 'Saving…' : 'Save destination'}</button>
    <p className="muted">Use the city name in English or Korean. Discover and Wishlist will warn before adding a place from a different city. You can still confirm an intentional day trip.</p>
    {message && <p role="status">{message}</p>}
  </form>;
}
