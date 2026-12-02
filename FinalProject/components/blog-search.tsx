'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import type { BlogResult } from '../lib/blog-search';
export default function BlogSearch() {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [results, setResults] = useState<BlogResult[] | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function search(term: string, requestedPage = 1) {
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
      const response = await fetch(`/api/blogs?${new URLSearchParams({ q: term, page: String(requestedPage) })}`, { headers: { Authorization: `Bearer ${token}` }, signal: current.signal, cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Search could not finish.');
      if (!current.signal.aborted) { setResults(body.results); setHasMore(body.hasMore); setPage(requestedPage); setSearched(term); }
    } catch (e) { if (!current.signal.aborted) setError(e instanceof Error ? e.message : 'Search could not finish.'); }
    finally { if (!current.signal.aborted) setBusy(false); }
  }
  return <section className="blog-search" aria-labelledby="blog-heading"><span className="eyebrow">FROM THE BLOGS</span><h2 id="blog-heading">Find a little travel inspiration</h2><p className="muted">Live results from Daum Blog Search. Korean search terms usually help. Articles open on their original websites; they are separate from the sample places below.</p><form className="blog-form" onSubmit={e => { e.preventDefault(); void search(query.trim()); }}><label htmlFor="blog-query">Search travel blogs<input id="blog-query" placeholder="Enter a city or travel topic" value={query} onChange={e => setQuery(e.target.value)} minLength={2} maxLength={100} required /></label><button className="primary" disabled={busy || query.trim().length < 2}>Search blogs</button></form>{busy && <p role="status">Searching blogs…</p>}{error && <p role="alert">{error}</p>}{results && <><p role="status" className="muted">{results.length ? `Page ${page} · Results for “${searched}”` : 'No blog results. Try another search.'}</p><div className="blog-results">{results.map(result => <article className="blog-result" key={result.url}><h3><a href={result.url} target="_blank" rel="noopener noreferrer">{result.title || 'Read blog post'} ↗</a></h3><p>{result.snippet}</p><small>{result.blogName} {result.publishedAt && `· ${result.publishedAt}`}</small></article>)}</div>{(page > 1 || hasMore) && <div className="chips"><button disabled={busy || page === 1} onClick={() => void search(searched, page - 1)}>Previous page</button><button disabled={busy || !hasMore} onClick={() => void search(searched, page + 1)}>Next page</button></div>}</>}</section>;
}
