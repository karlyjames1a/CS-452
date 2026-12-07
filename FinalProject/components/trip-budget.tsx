'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import { formatWon, MAX_WON, parseWon, summarizeCosts } from '../lib/trip-costs';
import type { ItineraryPlace } from '../lib/saved-place-itinerary';

export default function TripBudget({ tripId, places }: { tripId: string; places: ItineraryPlace[] }) {
  const [budget, setBudget] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setLoaded(false); setError('');
    const db = getSupabase();
    if (!db) { setError('Connect your session to load your budget.'); return; }
    void db.from('trip_budgets').select('budget_won').eq('trip_id', tripId).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      if (error) { setError('Budget could not load. Check that the trip budgets migration has been applied.'); return; }
      const amount = data?.budget_won ?? null;
      setBudget(amount); setDraft(amount == null ? '' : String(amount)); setLoaded(true);
    });
    return () => { live = false; };
  }, [tripId, retry]);
  const total = summarizeCosts(places);
  const remaining = budget == null ? null : budget - total.known;
  return <section className="trip-budget" aria-label="Trip budget">
    <h3>Trip budget</h3>
    <p className="muted">Per person · Korean won (₩). Enter your own estimates when adding a place, or use Edit on a saved stop. Totals include all selected stops, including those that need more time. Travel and other expenses count only if you add them to a stop’s estimate.</p>
    <p><strong>Known trip costs: {formatWon(total.known)}</strong>{total.unknown > 0 && <> · {total.unknown} {total.unknown === 1 ? 'stop has' : 'stops have'} an unknown cost</>}</p>
    {loaded && <p>{budget == null ? 'No trip budget set.' : <>Budget: {formatWon(budget)} · <strong>{remaining! < 0 ? `${formatWon(-remaining!)} over budget` : `${formatWon(remaining!)} remaining`}</strong>{total.unknown > 0 && ' before unknown costs'}</>}</p>}
    <form onSubmit={async event => {
      event.preventDefault(); if (busy || !loaded) return;
      setError(''); setNotice('');
      let amount: number | null;
      try { amount = parseWon(draft); } catch (e) { setError((e as Error).message); return; }
      const db = getSupabase(); if (!db) return;
      setBusy(true);
      try {
        // Update only the editable amount. A PostgREST upsert also updates
        // trip_id, which intentionally has no UPDATE grant.
        let result = await db.from('trip_budgets').update({ budget_won: amount }).eq('trip_id', tripId).select('budget_won').maybeSingle();
        if (!result.error && !result.data) {
          result = await db.from('trip_budgets').insert({ trip_id: tripId, budget_won: amount }).select('budget_won').single();
          // Another member may have created the row between our two requests.
          if (result.error?.code === '23505') result = await db.from('trip_budgets').update({ budget_won: amount }).eq('trip_id', tripId).select('budget_won').single();
        }
        if (result.error) throw result.error;
        if (!result.data) throw new Error('Budget is no longer accessible. Refresh trips and try again.');
        setBudget(result.data.budget_won); setNotice(amount == null ? 'Trip budget cleared.' : 'Trip budget saved.');
      } catch { setError('Budget could not save. Your previous budget has been kept. Try again.'); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={!loaded || busy}>
        <label>Trip budget per person (₩)<input type="number" min={0} max={MAX_WON} step={1} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Leave blank for no budget" /></label>
        <button type="submit">{busy ? 'Saving budget…' : 'Save budget'}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error} {!loaded && <button onClick={() => setRetry(n => n + 1)}>Retry budget</button>}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export function StopCostFields({ amount }: { amount?: number | null }) {
  const [kind, setKind] = useState(amount == null ? 'unknown' : amount === 0 ? 'free' : 'estimated');
  return <>
    <label>Cost type<select name="cost_kind" value={kind} onChange={e => setKind(e.target.value)}><option value="unknown">Unknown</option><option value="free">Free</option><option value="estimated">Estimated</option></select></label>
    {kind === 'estimated' && <label>Estimated cost per person (₩)<input name="cost_won" type="number" min={1} max={MAX_WON} step={1} required defaultValue={amount && amount > 0 ? amount : ''} /></label>}
  </>;
}
