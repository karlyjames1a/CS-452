'use client';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { getSupabase } from '../lib/supabase';
import { useRecentSearches } from './recent-searches';
import type { BlogResult } from '../lib/blog-search';
export type BlogSearchState = { rerun?: string; query: string; searched: string; results: BlogResult[] | null; page: number; hasMore: boolean; useKorean: boolean };
export const emptyBlogSearch: BlogSearchState = { query: '', searched: '', results: null, page: 1, hasMore: false, useKorean: true };
export default function BlogSearch({ state, onChange, userId, onChooseSource }: { onChooseSource?: (url: string) => void; userId?: string; state: BlogSearchState; onChange: Dispatch<SetStateAction<BlogSearchState>> }) {
  const { query, searched, results, page, hasMore, useKorean } = state;
  const history = useRecentSearches('blogs', userId);
  const searchQuery = query.trim();
  const setQuery = (query: string) => onChange(current => ({ ...current, query }));
  const setResults = (results: BlogResult[] | null) => onChange(current => ({ ...current, results }));
  const setHasMore = (hasMore: boolean) => onChange(current => ({ ...current, hasMore }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function search(term: string, requestedPage = 1, translate = useKorean, remember = true) {
    if (remember) history.remember(term);
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setBusy(true); setError('');
    // Do not keep showing unrelated results while a new query is loading or fails.
    setResults(null); setHasMore(false);
    try {
      const db = getSupabase();
      const session = await db?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) throw new Error('Connect your private session before using live blog search.');
      const response = await fetch(`/api/blogs?${new URLSearchParams({ q: term, page: String(requestedPage), translate: translate ? '1' : '0' })}`, { headers: { Authorization: `Bearer ${token}` }, signal: current.signal, cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Search could not finish.');
      if (!current.signal.aborted) { setResults(body.results); setHasMore(body.hasMore); onChange(current => ({ ...current, page: requestedPage, searched: body.query ?? term })); }
    } catch (e) { if (!current.signal.aborted) setError(e instanceof Error ? e.message : 'Search could not finish.'); }
    finally { if (!current.signal.aborted) setBusy(false); }
  }
  useEffect(() => {
    if (!state.rerun) return;
    void search(state.query.trim());
    onChange(current => ({ ...current, rerun: undefined }));
  }, [state.rerun]);
  return <section className="blog-search" aria-labelledby="blog-heading"><span className="eyebrow">FROM THE BLOGS</span><h2 id="blog-heading">Find a little travel inspiration</h2><p className="muted">Live results from Daum Blog Search. Korean search terms usually help. Articles open on their original websites. Find a place you like, then search for it below to save it.</p><form className="blog-form" onSubmit={e => { e.preventDefault(); void search(searchQuery); }}><label htmlFor="blog-query">Search travel blogs<input id="blog-query" placeholder="Enter a city or travel topic" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={100} required /></label><button className="primary" disabled={busy || searchQuery.length < 2 || searchQuery.length > 100}>Search blogs</button></form><div className="blog-query-helper"><label><input type="checkbox" checked={useKorean} onChange={e => onChange(current => ({ ...current, useKorean: e.target.checked }))} /> Translate search to Korean</label><p className="muted">Translates your search to Korean using Google Translate when available. A basic dictionary is used as a fallback. Only your search text is sent for translation.</p>{query.trim() && <p>Your search: <strong>{searchQuery}</strong></p>}{searchQuery.length > 100 && <p role="alert">Shorten your search to 100 characters.</p>}</div>{results && useKorean && <p className="muted">Google Translate is used when available; dictionary fallback may apply.</p>}{busy && <p role="status">Searching blogs…</p>}{error && <p role="alert">{error}</p>}{results && <><p role="status" className="muted">{results.length ? `Page ${page} · Results for “${searched}”` : 'No blog results. Try another search.'}</p><div className="blog-results">{results.map(result => <article className="blog-result" key={result.url}><h3><a href={result.url} target="_blank" rel="noopener noreferrer">{result.title || 'Read blog post'} ↗</a></h3><p>{result.snippet}</p><small>{result.blogName} {result.publishedAt && `· ${result.publishedAt}`}</small>{onChooseSource && <button type="button" onClick={() => onChooseSource(result.url)}>Use as source for a place</button>}</article>)}</div>{(page > 1 || hasMore) && <div className="chips"><button disabled={busy || page === 1} onClick={() => void search(searched, page - 1, false, false)}>Previous page</button><button disabled={busy || !hasMore} onClick={() => void search(searched, page + 1, false, false)}>Next page</button></div>}</>}</section>;
}
