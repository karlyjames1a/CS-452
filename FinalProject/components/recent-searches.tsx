'use client';
import { useEffect, useState } from 'react';
type Entry = { query: string; at: string };
function readHistory(key: string): Entry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is Entry => !!item && typeof item.query === 'string' && item.query.trim().length >= 2 && item.query.length <= 160 && typeof item.at === 'string' && Number.isFinite(Date.parse(item.at))).slice(0, 10) : [];
  } catch { return []; }
}
export function useRecentSearches(kind: 'blogs' | 'places', userId?: string) {
  const key = `bom-voyage:recent-searches:${userId ?? 'browser'}:${kind}`;
  const [state, setState] = useState<{ key: string; entries: Entry[] }>({ key, entries: [] });
  useEffect(() => { setState({ key, entries: readHistory(key) }); }, [key]);
  function update(entries: Entry[]) {
    setState({ key, entries });
    try { localStorage.setItem(key, JSON.stringify(entries)); } catch { /* History remains available in memory when browser storage is unavailable. */ }
  }
  return {
    entries: state.key === key ? state.entries : [],
    remember(query: string) {
      const text = query.trim();
      if (text.length < 2 || text.length > 160) return;
      const previous = state.key === key ? state.entries : readHistory(key);
      update([{ query: text, at: new Date().toISOString() }, ...previous.filter(entry => entry.query.toLowerCase() !== text.toLowerCase())].slice(0, 10));
    },
    clear() { update([]); },
  };
}
export default function RecentSearches({ history, busy, onSearch }: { history: ReturnType<typeof useRecentSearches>; busy: boolean; onSearch: (query: string) => void }) {
  if (!history.entries.length) return null;
  return <div className="recent-searches"><div className="recent-searches-heading"><h3>Recent searches</h3><button type="button" className="text-button" onClick={history.clear}>Clear history</button></div><p className="muted">Saved on this browser. Select a search to run it again.</p><ul>{history.entries.map(entry => <li key={entry.query}><button type="button" disabled={busy} onClick={() => onSearch(entry.query)}>{entry.query}</button><time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time></li>)}</ul></div>;
}
