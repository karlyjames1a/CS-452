'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';
// Provider titles live only in memory, never browser storage or Supabase.
const titles = new Map<string, string>();
export function rememberPlaceTitle(id: string, title: string) { titles.set(id, title); }
export function usePlaceTitles(ids: string[]) {
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([...new Set(ids)].sort());
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const wanted = JSON.parse(key) as string[];
    setFailed(false);
    setLoaded(Object.fromEntries(wanted.filter(id => titles.has(id)).map(id => [id, titles.get(id)!])));
    void (async () => {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      for (const id of wanted) {
        if (!live) return;
        if (titles.has(id)) continue;
        try {
          if (!token) throw new Error('Session unavailable');
          const response = await fetch(`/api/places?${new URLSearchParams({ id, titleOnly: '1' })}`, {
            headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
          });
          const body = await response.json();
          const title = body.results?.[0]?.name;
          if (!response.ok || typeof title !== 'string' || !title.trim()) throw new Error('Title unavailable');
          if (!live) return;
          titles.set(id, title); setLoaded(current => ({ ...current, [id]: title }));
        } catch {
          if (!live) return;
          setFailed(true);
          // Avoid repeating requests when authentication or quota is unavailable.
          break;
        }
      }
    })();
    return () => { live = false; controller.abort(); };
  }, [key, retry]);
  return { titles: loaded, titlesFailed: failed, retryTitles: () => setRetry(n => n + 1) };
}
