import { plannerRpc } from './cloud-store';
import { getSupabase } from './supabase';
import type { Trip } from './planner';
export type Invitation = { id: string; title: string; inviter: string };
export type SharingState = { sharedTrips: Trip[]; invitations: Invitation[] };
export type Participant = { id: string; username: string };
export type TripSharing = { owner: Participant; members: Participant[]; pending: Participant[] };
export async function sharingRpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T> {
  const db = getSupabase();
  if (!db) throw new Error('Sign in to share trips.');
  const { data, error } = await plannerRpc(db, name, args);
  if (error) throw new Error(error.code === '40001' ? 'This trip changed. Refresh trips before saving.' : error.code === '42501' ? 'This trip or invitation is no longer available to your account.' : error.message);
  if (data?.error) throw new Error(data.error);
  return data as T;
}
