'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import CancelButton from '@/components/ui/CancelButton';
import { deletePost } from '@/lib/api/adminBlog';

function Status({ post }) {
  if (post.isLive) return <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700">Live</span>;
  if (post.status === 'published') return <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[12px] font-medium text-sky-700">Scheduled</span>;
  return <span className="rounded-full bg-mist px-2.5 py-0.5 text-[12px] font-medium text-steel">Draft</span>;
}

const formatWhen = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not published');

/** Every post, drafts and scheduled ones included, with edit / view / delete. */
export default function PostList({ adminKey, posts, onEdit, onNew, onChanged }) {
  const [error, setError] = useState(null);

  async function remove(post) {
    setError(null);
    try {
      await deletePost(adminKey, post.id);
      onChanged();
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-jakarta text-2xl font-bold text-graphite">Blog posts</h1>
        <Button size="sm" onClick={onNew}>New post</Button>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-tally">{error}</p>}
      {posts.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-mist p-10 text-center text-steel">No posts yet. Write the first one.</p>
      ) : (
        <ul className="mt-6 divide-y divide-mist rounded-xl border border-mist">
          {posts.map((post) => (
            <li key={post.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => onEdit(post.id)} className="truncate text-left font-medium text-graphite hover:text-accent-violet">
                  {post.title}
                </button>
                <p className="mt-0.5 text-[12px] text-steel">
                  /blog/{post.slug} · {formatWhen(post.publishedAt)} · {post.readingTimeMinutes} min read
                </p>
              </div>
              <Status post={post} />
              <div className="flex items-center gap-2">
                {post.isLive && (
                  <a href={`/blog/${post.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm text-accent-violet underline">View</a>
                )}
                <Button variant="secondary" size="sm" onClick={() => onEdit(post.id)}>Edit</Button>
                <CancelButton label="Delete" question={`Delete “${post.title}” for good?`} confirmLabel="Yes, delete" keepLabel="Keep it" onCancel={() => remove(post)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
