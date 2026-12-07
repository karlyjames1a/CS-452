'use client';
import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';

export default function Account({ user, onSuccess }: { user?: User | null; onSuccess: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const guest = user?.is_anonymous;
  return <section className="panel account-panel"><h1>{user ? 'Your account' : mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Welcome back'}</h1>
    {user && <p>{guest ? 'Add email login to keep your existing trips and wishlist on other devices. Confirm your email, then return here to set a password.' : `Signed in as ${user.email}`}</p>}
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setMessage(''); setError('');
      const form = new FormData(event.currentTarget);
      const email = String(form.get('email') ?? '').trim();
      const password = String(form.get('password') ?? '');
      const db = getSupabase();
      try {
        if (!db) throw new Error('Supabase is not configured.');
        const redirect = `${window.location.origin}/?account=setup`;
        if (user) {
          const result = guest ? await db.auth.updateUser({ email }, { emailRedirectTo: redirect }) : await db.auth.updateUser({ password });
          if (result.error) throw result.error;
          setMessage(guest ? 'Check your email to confirm this account. After confirmation, open Account and set your password.' : 'Password saved. You can now sign in with your email and password.');
        } else if (mode === 'reset') {
          const result = await db.auth.resetPasswordForEmail(email, { redirectTo: redirect });
          if (result.error) throw result.error;
          setMessage('If an account exists, check your email for a password reset link.');
        } else {
          const result = mode === 'signup' ? await db.auth.signUp({ email, password, options: { emailRedirectTo: redirect } }) : await db.auth.signInWithPassword({ email, password });
          if (result.error) throw result.error;
          if (result.data.session) onSuccess();
          else setMessage('Check your email to confirm your account, then sign in.');
        }
      } catch (err) { setError(err instanceof Error ? err.message : 'Account request failed. Please retry.'); }
      finally { setBusy(false); }
    }}>
      {(!user || guest) && <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
      {mode !== 'reset' && !guest && <label>{user ? 'Set a new password' : 'Password'}<input name="password" type="password" minLength={8} required autoComplete={user || mode === 'signup' ? 'new-password' : 'current-password'} /></label>}
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : user ? guest ? 'Add email to this account' : 'Save password' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
    </form>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {!user && <div className="card-actions">{(['signin', 'signup', 'reset'] as const).filter(v => v !== mode).map(v => <button key={v} disabled={busy} onClick={() => { setMode(v); setError(''); setMessage(''); }}>{v === 'signin' ? 'Sign in' : v === 'signup' ? 'Create account' : 'Forgot password?'}</button>)}</div>}
    {user && !guest && <button disabled={busy} onClick={async () => { setBusy(true); const result = await getSupabase()!.auth.signOut(); setBusy(false); if (result.error) setError(result.error.message); else onSuccess(); }}>Sign out</button>}
  </section>;
}
