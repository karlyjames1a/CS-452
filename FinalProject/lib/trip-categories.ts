'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';
export type TripCategory = { id: string; slug: string; name_en: string };
export function useTripCategories() {
  const [categories, setCategories] = useState<TripCategory[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const db = getSupabase();
    if (!db) { setError(true); return; }
    void db.from('categories').select('id,slug,name_en').order('name_en').then(({ data, error }) => {
      if (live) { setError(!!error); setCategories(data ?? []); }
    });
    return () => { live = false; };
  }, []);
  return { categories, categoriesError: error };
}
