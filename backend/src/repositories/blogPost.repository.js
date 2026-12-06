const db = require('../db/client');

const TABLE = 'blog_posts';

// What lists and cards need. Never the full body: a list of 50 posts shouldn't carry 50 articles.
const SUMMARY_COLUMNS = [
  'id',
  'slug',
  'title',
  'excerpt',
  'primary_keyword',
  'cover_image_url',
  'cover_image_alt',
  'author_name',
  'status',
  'published_at',
  'reading_time_minutes',
  'created_at',
  'updated_at',
];

/** Visible to the public: published, and its publish time has arrived (this is how scheduling works). */
const isLive = (query) => query.where({ status: 'published' }).where('published_at', '<=', db.fn.now());

async function listLive({ limit, offset }) {
  const rows = await isLive(db(TABLE)).select(SUMMARY_COLUMNS).orderBy('published_at', 'desc').limit(limit).offset(offset);
  const [{ count }] = await isLive(db(TABLE)).count('* as count');
  return { rows, total: Number(count) };
}

async function findLiveBySlug(slug) {
  return isLive(db(TABLE)).where({ slug }).first();
}

/** Other live posts to suggest at the end of one: the newest few, not including this one. */
async function listRelated(slug, limit = 3) {
  return isLive(db(TABLE)).whereNot({ slug }).select(SUMMARY_COLUMNS).orderBy('published_at', 'desc').limit(limit);
}

async function listAll() {
  return db(TABLE).select(SUMMARY_COLUMNS).orderByRaw('COALESCE(published_at, created_at) DESC');
}

async function findById(id) {
  return db(TABLE).where({ id }).first();
}

async function findBySlug(slug) {
  return db(TABLE).where({ slug }).first();
}

async function insert(fields) {
  const [row] = await db(TABLE).insert(fields).returning('*');
  return row;
}

async function update(id, fields) {
  const [row] = await db(TABLE)
    .where({ id })
    .update({ ...fields, updated_at: db.fn.now() })
    .returning('*');
  return row;
}

async function remove(id) {
  return db(TABLE).where({ id }).del();
}

module.exports = { listLive, findLiveBySlug, listRelated, listAll, findById, findBySlug, insert, update, remove };
