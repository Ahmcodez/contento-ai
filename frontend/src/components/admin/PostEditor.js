'use client';

import { useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import Markdown from '@/components/blog/Markdown';
import { seoChecks } from '@/lib/blogSeo';
import { createPost, updatePost } from '@/lib/api/adminBlog';

const inputCls = 'w-full rounded-lg border border-mist bg-white px-3 py-2 text-sm text-graphite outline-none focus:border-accent-violet';
const labelCls = 'mb-1 block text-[13px] font-medium text-graphite';

/** "How to Turn Long Videos Into Shorts!" -> "how-to-turn-long-videos-into-shorts" (the server makes the same address). */
function slugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
}

// <input type="datetime-local"> wants local time without a zone; the API wants an ISO time.
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function emptyForm() {
  return { title: '', slug: '', excerpt: '', contentMd: '', metaTitle: '', metaDescription: '', primaryKeyword: '', keywords: '', coverImageUrl: '', coverImageAlt: '', authorName: 'The Contento Team', status: 'draft', publishedAt: '' };
}

function formFromPost(post) {
  return {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt || '',
    contentMd: post.contentMd || '',
    metaTitle: post.metaTitle || '',
    metaDescription: post.metaDescription || '',
    primaryKeyword: post.primaryKeyword || '',
    keywords: (post.keywords || []).join(', '),
    coverImageUrl: post.coverImageUrl || '',
    coverImageAlt: post.coverImageAlt || '',
    authorName: post.authorName,
    status: post.status,
    publishedAt: toLocalInput(post.publishedAt),
  };
}

function Counter({ value, min, max }) {
  const n = (value || '').length;
  const ok = n >= min && n <= max;
  return <span className={`text-[12px] ${n === 0 ? 'text-steel' : ok ? 'text-emerald-600' : 'text-amber-600'}`}>{n} / {max}</span>;
}

/**
 * Write or edit one post. `post` is null for a new one. Everything the website shows (and
 * everything a search engine reads) is a field here; the checklist on the right says what is still missing.
 */
export default function PostEditor({ adminKey, post, onSaved, onBack }) {
  const [form, setForm] = useState(post ? formFromPost(post) : emptyForm());
  const [slugTouched, setSlugTouched] = useState(Boolean(post));
  const [tab, setTab] = useState('write');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saved, setSaved] = useState(post || null);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setTitle = (e) => {
    const title = e.target.value;
    setForm((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));
  };

  const seo = useMemo(() => seoChecks(form), [form]);

  async function save(status) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const body = {
      title: form.title,
      slug: form.slug,
      excerpt: form.excerpt,
      contentMd: form.contentMd,
      metaTitle: form.metaTitle,
      metaDescription: form.metaDescription,
      primaryKeyword: form.primaryKeyword,
      keywords: form.keywords.split(',').map((k) => k.trim()).filter(Boolean),
      coverImageUrl: form.coverImageUrl,
      coverImageAlt: form.coverImageAlt,
      authorName: form.authorName,
      status,
      publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : '',
    };
    try {
      const data = saved ? await updatePost(adminKey, saved.id, body) : await createPost(adminKey, body);
      setSaved(data.post);
      setForm(formFromPost(data.post));
      setSlugTouched(true);
      const when = data.post.status === 'published' && !data.post.isLive ? ` It is scheduled and will go live on ${new Date(data.post.publishedAt).toLocaleString()}.` : '';
      setNotice(data.post.status === 'published' ? `Published.${when}` : 'Saved as a draft. It is not visible on the site.');
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const isPublished = form.status === 'published';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-sm text-steel hover:text-graphite">
          ← All posts
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {saved?.isLive && (
            <a href={`/blog/${saved.slug}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-accent-violet underline">
              View live post
            </a>
          )}
          <Button variant="secondary" size="sm" onClick={() => save('draft')} loading={saving}>
            {isPublished ? 'Unpublish (save as draft)' : 'Save draft'}
          </Button>
          <Button size="sm" onClick={() => save('published')} loading={saving}>
            {isPublished ? 'Update post' : 'Publish'}
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-tally/30 bg-tally/5 px-4 py-3 text-sm text-tally">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <div>
            <label htmlFor="title" className={labelCls}>Title (your headline, H1)</label>
            <input id="title" className={inputCls} value={form.title} onChange={setTitle} placeholder="How to Turn a Long Video Into Shorts" />
          </div>
          <div>
            <label htmlFor="slug" className={labelCls}>Web address</label>
            <div className="flex items-center gap-2 text-sm text-steel">
              <span>/blog/</span>
              <input id="slug" className={inputCls} value={form.slug} onChange={(e) => { setSlugTouched(true); setForm((f) => ({ ...f, slug: e.target.value.toLowerCase() })); }} placeholder="made-from-the-title" />
            </div>
            <p className="mt-1 text-[12px] text-steel">Short, lowercase, with the main phrase in it. Changing it after publishing breaks links that already point here.</p>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="excerpt" className={labelCls}>Excerpt (shown under the headline and on the blog list)</label>
              <Counter value={form.excerpt} min={80} max={400} />
            </div>
            <textarea id="excerpt" rows={2} className={inputCls} value={form.excerpt} onChange={set('excerpt')} />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[13px] font-medium text-graphite">Article (Markdown)</span>
              <div className="flex gap-1 rounded-lg border border-mist p-0.5 text-[13px]">
                {[['write', 'Write'], ['preview', 'Preview']].map(([t, label]) => (
                  <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-md px-3 py-1 ${tab === t ? 'bg-graphite text-white' : 'text-steel'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {tab === 'write' ? (
              <textarea rows={28} className={`${inputCls} font-mono leading-relaxed`} value={form.contentMd} onChange={set('contentMd')} spellCheck placeholder={'Start with the answer, in the reader’s words.\n\n## A section heading\n\nParagraphs, **bold**, [links](/video-downloader), lists and tables all work.'} />
            ) : (
              <div className="min-h-[300px] rounded-lg border border-mist p-6">
                {form.contentMd.trim() ? <Markdown>{form.contentMd}</Markdown> : <p className="text-sm text-steel">Nothing to preview yet.</p>}
              </div>
            )}
            <p className="mt-1 text-[12px] text-steel">
              <code>## Heading</code> makes a section (and a table of contents entry) · <code>**bold**</code> · <code>[text](/page)</code> for links · <code>![describe the image](https://…)</code> for images · <code>- item</code> for lists. {seo.words} words.
            </p>
          </div>

          <fieldset className="space-y-4 rounded-xl border border-mist p-5">
            <legend className="px-2 text-[13px] font-semibold text-graphite">What search engines show</legend>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="metaTitle" className={labelCls}>Search title (leave empty to use the title)</label>
                <Counter value={form.metaTitle || form.title} min={30} max={65} />
              </div>
              <input id="metaTitle" className={inputCls} value={form.metaTitle} onChange={set('metaTitle')} />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="metaDescription" className={labelCls}>Meta description</label>
                <Counter value={form.metaDescription} min={120} max={160} />
              </div>
              <textarea id="metaDescription" rows={2} className={inputCls} value={form.metaDescription} onChange={set('metaDescription')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="primaryKeyword" className={labelCls}>Primary keyword</label>
                <input id="primaryKeyword" className={inputCls} value={form.primaryKeyword} onChange={set('primaryKeyword')} placeholder="turn youtube video into shorts" />
              </div>
              <div>
                <label htmlFor="keywords" className={labelCls}>Related keywords (comma separated)</label>
                <input id="keywords" className={inputCls} value={form.keywords} onChange={set('keywords')} />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4 rounded-xl border border-mist p-5">
            <legend className="px-2 text-[13px] font-semibold text-graphite">Image, author and timing</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="coverImageUrl" className={labelCls}>Cover image address (https, 1200 × 630 works best)</label>
                <input id="coverImageUrl" className={inputCls} value={form.coverImageUrl} onChange={set('coverImageUrl')} placeholder="https://…" />
              </div>
              <div>
                <label htmlFor="coverImageAlt" className={labelCls}>Cover image description</label>
                <input id="coverImageAlt" className={inputCls} value={form.coverImageAlt} onChange={set('coverImageAlt')} />
              </div>
              <div>
                <label htmlFor="authorName" className={labelCls}>Author shown on the post</label>
                <input id="authorName" className={inputCls} value={form.authorName} onChange={set('authorName')} />
              </div>
              <div>
                <label htmlFor="publishedAt" className={labelCls}>Publish date and time</label>
                <input id="publishedAt" type="datetime-local" className={inputCls} value={form.publishedAt} onChange={set('publishedAt')} />
                <p className="mt-1 text-[12px] text-steel">Leave empty to publish right away. A time in the future schedules the post: it goes live by itself.</p>
              </div>
            </div>
          </fieldset>
        </div>

        <aside aria-label="SEO checklist" className="lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-xl border border-mist p-5">
            <p className="font-jakarta text-sm font-semibold text-graphite">
              SEO checklist · {seo.passed}/{seo.total}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(seo.passed / seo.total) * 100}%` }} />
            </div>
            <ul className="mt-4 space-y-3 text-[13px]">
              {seo.checks.map((c) => (
                <li key={c.id} className="flex gap-2">
                  <span aria-hidden="true" className={c.ok ? 'text-emerald-600' : 'text-amber-600'}>{c.ok ? '✓' : '!'}</span>
                  <span>
                    <span className={c.ok ? 'text-graphite' : 'font-medium text-graphite'}>{c.label}</span>
                    {!c.ok && <span className="block text-steel">{c.tip}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-mist pt-3 text-[12px] leading-relaxed text-steel">These are common rules of thumb, not a ranking guarantee. Write for the reader first.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
