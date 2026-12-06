const request = require('supertest');
const config = require('../src/config');
const createApp = require('../src/app');
const db = require('../src/db/client');
const { slugify, readingTimeMinutes } = require('../src/services/blog.service');

const app = createApp();
// The config is already loaded by the test setup, and the admin middleware reads this on every request.
const KEY = 'test-admin-key-0123456789';
config.adminApiKey = KEY;
const admin = (req) => req.set('X-Admin-Key', KEY);

const LONG = `${'This is a sentence with enough words in it to count as real content. '.repeat(8)}`.trim();
const body = (o = {}) => ({ title: 'How To Turn Long Videos Into Shorts', excerpt: 'A short summary for the list page.', contentMd: LONG, ...o });
const create = (o) => admin(request(app).post('/api/v1/admin/blog/posts')).send(body(o));
const publish = (o) => create({ status: 'published', ...o });
const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

beforeEach(async () => {
  await resetDb();
});

describe('slugify and reading time', () => {
  it.each([
    ['How to Turn Long Videos Into Shorts!', 'how-to-turn-long-videos-into-shorts'],
    ['Café & Résumé: Naïve Tips', 'cafe-and-resume-naive-tips'],
    ['  --Hello,   World--  ', 'hello-world'],
    ['100% Free: YouTube → MP4?', '100-free-youtube-mp4'],
    ['???', ''],
  ])('%s -> %s', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('never ends with a hyphen after being cut to length', () => {
    const slug = slugify(`${'word '.repeat(40)}`);
    expect(slug.length).toBeLessThanOrEqual(100);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('rounds reading time up, at 220 words a minute, never below 1', () => {
    expect(readingTimeMinutes('')).toBe(1);
    expect(readingTimeMinutes('word '.repeat(220))).toBe(1);
    expect(readingTimeMinutes('word '.repeat(221))).toBe(2);
    expect(readingTimeMinutes('word '.repeat(1100))).toBe(5);
  });
});

describe('admin access', () => {
  it.each([
    ['get', '/api/v1/admin/blog/posts'],
    ['post', '/api/v1/admin/blog/posts'],
  ])('%s %s needs the admin key', async (method, url) => {
    expect((await request(app)[method](url).send(body())).status).toBe(401);
    expect((await request(app)[method](url).set('X-Admin-Key', 'wrong').send(body())).status).toBe(401);
  });

  it('never caches admin responses', async () => {
    const res = await admin(request(app).get('/api/v1/admin/blog/posts'));
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('creating and editing posts', () => {
  it('saves a draft with a web address made from the title, and the reading time', async () => {
    const res = await create({ contentMd: 'word '.repeat(660) });
    expect(res.status).toBe(201);
    expect(res.body.post).toMatchObject({ slug: 'how-to-turn-long-videos-into-shorts', status: 'draft', readingTimeMinutes: 3, isLive: false, publishedAt: null });
  });

  it('lets a draft be short and unfinished', async () => {
    const res = await create({ excerpt: '', contentMd: 'just a start' });
    expect(res.status).toBe(201);
  });

  it('refuses to publish a post without an excerpt or enough content, and says why', async () => {
    const noExcerpt = await publish({ excerpt: '' });
    expect(noExcerpt.status).toBe(422);
    expect(noExcerpt.body.error.code).toBe('NOT_PUBLISHABLE');
    expect(noExcerpt.body.error.message).toMatch(/excerpt/);
    const tooShort = await publish({ contentMd: 'too short' });
    expect(tooShort.body.error.message).toMatch(/300 characters/);
    expect(await db('blog_posts')).toHaveLength(0);
  });

  it('publishes now when no date is given, and keeps that date when edited later', async () => {
    const first = await publish();
    expect(first.body.post.isLive).toBe(true);
    const id = first.body.post.id;
    const originalDate = first.body.post.publishedAt;

    await new Promise((r) => setTimeout(r, 15));
    const edited = await admin(request(app).put(`/api/v1/admin/blog/posts/${id}`)).send(body({ status: 'published', title: 'A better title' }));
    expect(edited.status).toBe(200);
    expect(edited.body.post.title).toBe('A better title');
    expect(edited.body.post.publishedAt).toBe(originalDate); // editing is not re-publishing
    expect(edited.body.post.slug).toBe('how-to-turn-long-videos-into-shorts'); // the address does not change by itself
  });

  it('can unpublish a post by saving it as a draft', async () => {
    const { body: made } = await publish();
    await admin(request(app).put(`/api/v1/admin/blog/posts/${made.post.id}`)).send(body({ status: 'draft' }));
    expect((await request(app).get(`/api/v1/blog/posts/${made.post.slug}`)).status).toBe(404);
  });

  it('refuses a web address another post uses, on create and on edit', async () => {
    await create();
    const dup = await create();
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SLUG_TAKEN');

    const other = await create({ title: 'Something else' });
    const clash = await admin(request(app).put(`/api/v1/admin/blog/posts/${other.body.post.id}`)).send(body({ slug: 'how-to-turn-long-videos-into-shorts' }));
    expect(clash.status).toBe(409);
  });

  it.each(['Has Spaces', 'under_score', '-leading', 'trailing-', 'double--hyphen', '../../etc'])('rejects the web address %p', async (slug) => {
    expect((await create({ slug })).status).toBe(422);
  });

  it.each(['http://example.com/a.jpg', 'javascript:alert(1)', 'not a url', 'data:image/png;base64,AAAA'])('only accepts an https cover image, not %p', async (coverImageUrl) => {
    expect((await create({ coverImageUrl })).status).toBe(422);
  });

  it('accepts an https cover image, an empty one, and removes duplicate keywords', async () => {
    const ok = await create({ coverImageUrl: 'https://example.com/cover.jpg', keywords: ['a', 'b', 'a'] });
    expect(ok.status).toBe(201);
    const full = await admin(request(app).get(`/api/v1/admin/blog/posts/${ok.body.post.id}`));
    expect(full.body.post.keywords).toEqual(['a', 'b']);
    const none = await create({ title: 'No cover', coverImageUrl: '' });
    expect(none.status).toBe(201);
    expect(none.body.post.coverImageUrl).toBeNull();
  });

  it('lists every post, drafts included, without the article bodies; and returns one in full', async () => {
    await create({ title: 'Draft one' });
    const live = await publish({ title: 'Live one', metaDescription: 'Meta desc', primaryKeyword: 'long video to shorts' });
    const list = await admin(request(app).get('/api/v1/admin/blog/posts'));
    expect(list.body.posts.map((p) => p.title).sort()).toEqual(['Draft one', 'Live one']);
    expect(list.body.posts[0]).not.toHaveProperty('contentMd');
    const one = await admin(request(app).get(`/api/v1/admin/blog/posts/${live.body.post.id}`));
    expect(one.body.post).toMatchObject({ contentMd: LONG, metaDescription: 'Meta desc', primaryKeyword: 'long video to shorts' });
  });

  it('deletes a post', async () => {
    const { body: made } = await create();
    expect((await admin(request(app).delete(`/api/v1/admin/blog/posts/${made.post.id}`))).status).toBe(204);
    expect((await admin(request(app).get(`/api/v1/admin/blog/posts/${made.post.id}`))).status).toBe(404);
    expect((await admin(request(app).delete(`/api/v1/admin/blog/posts/${made.post.id}`))).status).toBe(404);
  });

  it('404s for an unknown id and 422s for a malformed one', async () => {
    expect((await admin(request(app).get('/api/v1/admin/blog/posts/00000000-0000-0000-0000-000000000000'))).status).toBe(404);
    expect((await admin(request(app).get('/api/v1/admin/blog/posts/nope'))).status).toBe(422);
  });
});

describe('what the public can see', () => {
  it('lists only live posts, newest first, without article bodies, and lets the page be cached briefly', async () => {
    await publish({ title: 'Older post', publishedAt: hoursFromNow(-48) });
    await publish({ title: 'Newer post', publishedAt: hoursFromNow(-1) });
    await create({ title: 'Just a draft' });

    const res = await request(app).get('/api/v1/blog/posts');
    expect(res.status).toBe(200);
    expect(res.body.posts.map((p) => p.title)).toEqual(['Newer post', 'Older post']);
    expect(res.body.total).toBe(2);
    expect(res.body.posts[0]).not.toHaveProperty('contentMd');
    expect(res.headers['cache-control']).toMatch(/public, max-age=60/);
  });

  it('paginates', async () => {
    for (let i = 1; i <= 5; i += 1) await publish({ title: `Post ${i}`, publishedAt: hoursFromNow(-i) });
    const page2 = await request(app).get('/api/v1/blog/posts?page=2&pageSize=2');
    expect(page2.body.posts.map((p) => p.title)).toEqual(['Post 3', 'Post 4']);
    expect(page2.body).toMatchObject({ page: 2, pageSize: 2, total: 5 });
    expect((await request(app).get('/api/v1/blog/posts?pageSize=500')).status).toBe(422);
  });

  it('hides a post scheduled for the future, then shows it once its time has come', async () => {
    const scheduled = await publish({ title: 'Coming soon', publishedAt: hoursFromNow(5) });
    expect(scheduled.body.post.isLive).toBe(false);
    expect((await request(app).get('/api/v1/blog/posts')).body.posts).toHaveLength(0);
    expect((await request(app).get('/api/v1/blog/posts/coming-soon')).status).toBe(404);

    await db('blog_posts').where({ slug: 'coming-soon' }).update({ published_at: hoursFromNow(-1) });
    expect((await request(app).get('/api/v1/blog/posts')).body.posts).toHaveLength(1);
    expect((await request(app).get('/api/v1/blog/posts/coming-soon')).status).toBe(200);
  });

  it('returns a post in full with its search-engine fields, plus other posts to read next', async () => {
    await publish({ title: 'Main post', metaTitle: 'Custom SEO title', metaDescription: 'Custom description', keywords: ['one', 'two'], publishedAt: hoursFromNow(-2) });
    await publish({ title: 'Other post', publishedAt: hoursFromNow(-3) });
    await create({ title: 'Draft post' });

    const res = await request(app).get('/api/v1/blog/posts/main-post');
    expect(res.status).toBe(200);
    expect(res.body.post).toMatchObject({ title: 'Main post', contentMd: LONG, metaTitle: 'Custom SEO title', metaDescription: 'Custom description', keywords: ['one', 'two'], isLive: true });
    expect(res.body.related.map((p) => p.title)).toEqual(['Other post']); // not itself, not drafts
  });

  it('404s for a draft, a missing post, and 422s for a malformed address', async () => {
    await create({ title: 'Hidden draft' });
    expect((await request(app).get('/api/v1/blog/posts/hidden-draft')).status).toBe(404);
    expect((await request(app).get('/api/v1/blog/posts/no-such-post')).status).toBe(404);
    expect((await request(app).get('/api/v1/blog/posts/Bad_Slug')).status).toBe(422);
  });
});
