const asyncHandler = require('../utils/asyncHandler');
const blogService = require('../services/blog.service');

// Public pages are the same for everyone, so let browsers and a CDN keep them for a minute and
// serve a slightly stale copy while they refresh. A new post shows up within a few minutes.
const CACHE = 'public, max-age=60, stale-while-revalidate=300';

const listPublic = asyncHandler(async (req, res) => {
  res.set('Cache-Control', CACHE);
  res.json(await blogService.publicList(req.query));
});

const getPublic = asyncHandler(async (req, res) => {
  res.set('Cache-Control', CACHE);
  res.json(await blogService.publicGet(req.params.slug));
});

// Admin responses are private and must never be cached.
const noStore = (res) => res.set('Cache-Control', 'no-store');

const adminList = asyncHandler(async (req, res) => {
  noStore(res);
  res.json({ posts: await blogService.adminList() });
});

const adminGet = asyncHandler(async (req, res) => {
  noStore(res);
  res.json({ post: await blogService.adminGet(req.params.id) });
});

const adminCreate = asyncHandler(async (req, res) => {
  noStore(res);
  res.status(201).json({ post: await blogService.create(req.body) });
});

const adminUpdate = asyncHandler(async (req, res) => {
  noStore(res);
  res.json({ post: await blogService.update(req.params.id, req.body) });
});

const adminDelete = asyncHandler(async (req, res) => {
  noStore(res);
  await blogService.remove(req.params.id);
  res.status(204).end();
});

module.exports = { listPublic, getPublic, adminList, adminGet, adminCreate, adminUpdate, adminDelete };
