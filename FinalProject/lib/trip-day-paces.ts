'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from './supabase';
import { sharingRpc } from './sharing';
import { dayPace, type Trip } from './planner';

export function useTripDayPaces(trips: Trip[], refresh: number) {
  const ids = JSON.stringify(trips.map(t => t.id).sort());
  const key = `${ids}:${refresh}`;
  const [state, setState] = useState<{ key: string; values: Record<string, NonNullable<Trip['dayPaces']>> }>({ key: '', values: {} });
  const [error, setError] = useState('');
  const saving = useRef(false);
  useEffect(() => {
    let live = true;
    setError('');
    const db = getSupabase();
    const tripIds = JSON.parse(ids) as string[];
    if (!db || !tripIds.length) { setState({ key, values: {} }); return; }
    void db.from('trip_day_paces').select('trip_id,day,pace').in('trip_id', tripIds).then(({ data, error }) => {
      if (!live) return;
      if (error) setError('Daily pace settings could not load. Apply 202612080001_day_paces.sql in Supabase, then refresh trips.');
      else {
        const values: Record<string, NonNullable<Trip['dayPaces']>> = {};
        for (const row of data ?? []) (values[row.trip_id] ??= {})[String(row.day)] = row.pace;
        setState({ key, values });
      }
    });
    return () => { live = false; };
  }, [key, ids]);
  const enriched = trips.map(trip => ({ ...trip, dayPaces: state.key === key ? state.values[trip.id] ?? trip.dayPaces ?? {} : {} }));
  async function save(trip: Trip, day: number, pace: Trip['pace']) {
    if (saving.current || state.key !== key) throw new Error('Wait for daily pace settings to finish loading.');
    saving.current = true;
    try {
      const dayPaces = await sharingRpc<NonNullable<Trip['dayPaces']>>('save_trip_day_pace', { target_trip: trip.id, target_day: day, new_pace: pace, expected_pace: dayPace(trip, day), expected_days: trip.days });
      setState(current => current.key === key ? { ...current, values: { ...current.values, [trip.id]: dayPaces } } : current);
    } finally { saving.current = false; }
  }
  return { trips: enriched, ready: state.key === key && !error, error, save };
}
