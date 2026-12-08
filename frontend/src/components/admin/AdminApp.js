'use client';

import { useCallback, useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import PostEditor from '@/components/admin/PostEditor';
import PostList from '@/components/admin/PostList';
import { getPost, listPosts } from '@/lib/api/adminBlog';

// The key lives in this tab only: closing the tab signs you out, and it is never written to disk.
const KEY_STORAGE = 'contento_admin_key';

export default function AdminApp() {
  const [adminKey, setAdminKey] = useState(null);
  const [input, setInput] = useState('');
  const [posts, setPosts] = useState([]);
  const [view, setView] = useState({ name: 'list' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const load = useCallback(async (key) => {
    const data = await listPosts(key);
    setPosts(data.posts);
  }, []);

  function signOut(message = null) {
    try {
      sessionStorage.removeItem(KEY_STORAGE);
    } catch {
      // storage can be blocked; signing out of memory is what matters
    }
    setAdminKey(null);
    setPosts([]);
    setView({ name: 'list' });
    setError(message);
  }

  // Pick the key back up after a page reload within the same tab.
  useEffect(() => {
    let stored = null;
    try {
      stored = sessionStorage.getItem(KEY_STORAGE);
    } catch {
      // blocked storage: just show the sign-in form
    }
    if (!stored) {
      setReady(true);
      return;
    }
    load(stored)
      .then(() => setAdminKey(stored))
      .catch(() => signOut())
      .finally(() => setReady(true));
  }, [load]);

  async function signIn(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const key = input.trim();
      await load(key);
      try {
        sessionStorage.setItem(KEY_STORAGE, key);
      } catch {
        // fine: they will sign in again after a reload
      }
      setAdminKey(key);
      setInput('');
    } catch (err) {
      setError(err.status === 404 ? 'Admin is switched off on the server: set ADMIN_API_KEY there first.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    try {
      await load(adminKey);
    } catch (err) {
      if (err.status === 401) signOut('Your admin key stopped working. Sign in again.');
    }
  }

  async function edit(id) {
    try {
      const data = await getPost(adminKey, id);
      setView({ name: 'edit', post: data.post });
    } catch (err) {
      setError(err.message);
    }
  }

  if (!ready) return <p className="p-10 text-center text-steel">Loading…</p>;

  if (!adminKey) {
    return (
      <form onSubmit={signIn} className="mx-auto mt-24 max-w-sm rounded-2xl border border-mist bg-white p-8 shadow-sm">
        <h1 className="font-jakarta text-xl font-bold text-graphite">Blog admin</h1>
        <p className="mt-2 text-sm text-steel">Enter the admin key (the ADMIN_API_KEY set on your server). It is kept only in this browser tab.</p>
        <label htmlFor="admin-key" className="mt-5 block text-[13px] font-medium text-graphite">Admin key</label>
        <input id="admin-key" type="password" autoComplete="off" value={input} onChange={(e) => setInput(e.target.value)} className="mt-1 w-full rounded-lg border border-mist px-3 py-2 text-sm outline-none focus:border-accent-violet" />
        {error && <p role="alert" className="mt-3 text-sm text-tally">{error}</p>}
        <Button type="submit" className="mt-5 w-full" loading={busy} disabled={!input.trim()}>Open admin</Button>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between border-b border-mist pb-4">
        <span className="font-jakarta text-sm font-semibold text-graphite">Contento admin</span>
        <button type="button" onClick={() => signOut()} className="text-sm text-steel hover:text-graphite">Sign out</button>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-tally">{error}</p>}
      {view.name === 'list' ? (
        <PostList adminKey={adminKey} posts={posts} onEdit={edit} onNew={() => setView({ name: 'edit', post: null })} onChanged={refresh} />
      ) : (
        <PostEditor key={view.post?.id || 'new'} adminKey={adminKey} post={view.post} onSaved={refresh} onBack={() => { setView({ name: 'list' }); refresh(); }} />
      )}
    </div>
  );
}
