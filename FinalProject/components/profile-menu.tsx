'use client';
import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';

export default function ProfileMenu({ username, user, onAccount, onRecentSearches }: { username: string; user: User; onAccount: () => void; onRecentSearches: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  async function logout() {
    if (user.is_anonymous && !window.confirm('This account has no email login yet. Logging out may permanently lose access to its trips and wishlist. To keep access, cancel and add email login in Account first. Log out anyway?')) return;
    setBusy(true); setError('');
    try {
      const db = getSupabase();
      if (!db) throw new Error('Could not connect. Please try again.');
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
      window.location.reload();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not log out. Please try again.'); setBusy(false); }
  }
  return <div className="profile-dropdown" ref={container} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
    <button ref={trigger} className="profile profile-trigger" aria-expanded={open} aria-controls="profile-options" onClick={() => setOpen(value => !value)}>
      <span className="avatar" aria-hidden="true">{username[0].toUpperCase()}</span><span className="profile-name">{username}</span><span aria-hidden="true">⌄</span>
    </button>
    {open && <div id="profile-options" className="profile-options" aria-label="User profile">
      <strong>{username}</strong><p className="muted">{user.email || 'Browser account'}</p>
      <button disabled={busy} onClick={() => { setOpen(false); onRecentSearches(); }}>Recent searches</button>
      <button disabled={busy} onClick={() => { setOpen(false); onAccount(); }}>Account settings</button>
      <button disabled={busy} onClick={() => void logout()}>{busy ? 'Logging out…' : 'Log out'}</button>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
