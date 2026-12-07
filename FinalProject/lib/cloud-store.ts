import { stripDemoPlaces } from './demo-cleanup';
export { stripDemoPlaces } from './demo-cleanup';
import type { Trip } from './planner';
import { getSupabase } from './supabase';
import type { SupabaseClient } from '@supabase/supabase-js';
export type Store = { username: string; wishlist: string[]; trips: Trip[] };
export type CloudState = { version: number; tripRevisions: Record<string, number>; state: Store };
const aliases = ['hanok', 'gyeonggi', 'nambu', 'omokdae', 'deokjin', 'jaman'];
function placeId(id: string, toDatabase: boolean) {
  if (toDatabase) {
    const i = aliases.indexOf(id);
    if (i < 0) throw new Error('This place is not in the connected demo catalog.');
    return `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
  }
  const i = aliases.findIndex((_, i) => id === `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
  if (i < 0) throw new Error('Your account contains places this version cannot display. Your cloud data has not been changed.');
  return aliases[i];
}
function convert(state: Store, toDatabase: boolean): Store {
  state = stripDemoPlaces(state);
  const id = (value: string) => placeId(value, toDatabase);
  return { ...state, wishlist: state.wishlist.map(id), trips: state.trips.map(t => ({ ...t, selected: t.selected.map(id), schedule: t.schedule ? { ...t.schedule, stops: t.schedule.stops.map(s => ({ ...s, placeId: id(s.placeId) })), unscheduled: t.schedule.unscheduled.map(s => ({ ...s, placeId: id(s.placeId) })) } : undefined })) };
}
function explain(error: { code?: string; message: string }) {
  if (error.code === '23505') return new Error('That username is taken. Choose another username.');
  if (error.code === '22023' || error.code === '23514') return new Error('The planner data failed validation. Check trip settings and generate a new itinerary preview.');
  if (error.code === '23503') return new Error('Required reference data is missing. Run supabase/seed.sql, then retry.');
  if (error.code === '40001') return new Error('Your cloud data changed in another tab or session. Reload before making more changes.');
  if (['PGRST202', '42703'].includes(error.code ?? '')) return new Error('Cloud setup is incomplete. Run migration 202612010001_connected_planner.sql in Supabase.');
  return new Error('Could not connect or save to Supabase. Check your connection and cloud setup, then retry.');
}
const sessionRecoveryMessage = 'Your session could not be refreshed. Retry connection. Keep this browser’s saved data to preserve access to your account.';
async function plannerRpc(db: SupabaseClient, name: string, args?: Record<string, unknown>) {
  let result = await db.rpc(name, args);
  // PostgREST can reject a token that the browser still considers current.
  // Refresh the existing account and retry once; never replace it with a new user.
  if (result.error?.code === 'PGRST303' && /expired/i.test(result.error.message)) {
    const previous = await db.auth.getSession();
    if (previous.error || !previous.data.session) throw new Error(sessionRecoveryMessage);
    const refreshed = await db.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session || refreshed.data.session.user.id !== previous.data.session.user.id) {
      throw new Error(sessionRecoveryMessage);
    }
    result = await db.rpc(name, args);
    if (result.error?.code === 'PGRST303') throw new Error(sessionRecoveryMessage);
  }
  return result;
}
export async function connectCloud(): Promise<CloudState | null> {
  const db = getSupabase();
  if (!db) return null;
  const session = await db.auth.getSession();
  if (session.error) throw explain(session.error);
  if (!session.data.session) {
    const result = await db.auth.signInAnonymously();
    if (result.error) throw new Error('Could not start a private session. Enable anonymous sign-ins in Supabase Authentication and try again.');
  }
  const { data, error } = await plannerRpc(db, 'get_planner_state');
  if (error) throw explain(error);
  return { ...data, state: convert(data.state, false) };
}
export async function persistCloud(next: Store, cloud: CloudState): Promise<CloudState> {
  const db = getSupabase();
  if (!db) throw new Error('Supabase is not configured.');
  const { data, error } = await plannerRpc(db, 'save_planner_state', { payload: convert(next, true), expected_version: cloud.version, expected_trip_revisions: cloud.tripRevisions });
  if (error) throw explain(error);
  return { ...data, state: convert(data.state, false) };
}
