const AppError = require('../utils/AppError');
const blogPostRepository = require('../repositories/blogPost.repository');

const WORDS_PER_MINUTE = 220;
const MIN_PUBLISH_CHARS = 300;

/** "How to Turn Long Videos Into Shorts!" -> "how-to-turn-long-videos-into-shorts" */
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

function readingTimeMinutes(markdown) {
  const words = String(markdown || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

const toDateOrNull = (v) => (v ? new Date(v) : null);

/** The API's shape for a post. Dates as ISO strings; `isLive` says whether the public can see it right now. */
function present(row, { withContent = false } = {}) {
  const publishedAt = row.published_at ? new Date(row.published_at) : null;
  const post = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    primaryKeyword: row.primary_keyword,
    coverImageUrl: row.cover_image_url,
    coverImageAlt: row.cover_image_alt,
    authorName: row.author_name,
    status: row.status,
    publishedAt: publishedAt ? publishedAt.toISOString() : null,
    updatedAt: new Date(row.updated_at).toISOString(),
    readingTimeMinutes: row.reading_time_minutes,
    isLive: row.status === 'published' && publishedAt !== null && publishedAt <= new Date(),
  };
  if (withContent) {
    post.contentMd = row.content_md;
    post.metaTitle = row.meta_title;
    post.metaDescription = row.meta_description;
    post.keywords = row.keywords || [];
  }
  return post;
}

function assertPublishable(fields) {
  if (fields.status !== 'published') return;
  const problems = [];
  if (!fields.excerpt) problems.push('an excerpt');
  if (fields.content_md.length < MIN_PUBLISH_CHARS) problems.push(`at least ${MIN_PUBLISH_CHARS} characters of content`);
  if (problems.length > 0) {
    throw AppError.badRequest(`A published post needs ${problems.join(' and ')}. Save it as a draft until it has them.`, 'NOT_PUBLISHABLE');
  }
}

/** Request body (camelCase) -> database columns, with the derived ones filled in. */
function toColumns(body, existing) {
  const slug = body.slug || (existing ? existing.slug : slugify(body.title));
  if (!slug) throw AppError.badRequest('Could not make a web address from that title. Enter one yourself.', 'VALIDATION_ERROR');

  let publishedAt = toDateOrNull(body.publishedAt);
  if (body.status === 'published' && !publishedAt) {
    // Publishing without a date: keep the original date if it was already published, otherwise now.
    publishedAt = existing && existing.published_at ? new Date(existing.published_at) : new Date();
  }

  const fields = {
    slug,
    title: body.title,
    excerpt: body.excerpt,
    content_md: body.contentMd,
    meta_title: body.metaTitle,
    meta_description: body.metaDescription,
    primary_keyword: body.primaryKeyword,
    keywords: JSON.stringify(body.keywords),
    cover_image_url: body.coverImageUrl,
    cover_image_alt: body.coverImageAlt,
    author_name: body.authorName,
    status: body.status,
    published_at: publishedAt,
    reading_time_minutes: readingTimeMinutes(body.contentMd),
  };
  assertPublishable(fields);
  return fields;
}

const isUniqueViolation = (err) => err && err.code === '23505';

async function create(body) {
  const fields = toColumns(body, null);
  try {
    return present(await blogPostRepository.insert(fields), { withContent: true });
  } catch (err) {
    if (isUniqueViolation(err)) throw AppError.conflict(`Another post already uses the address "${fields.slug}".`, 'SLUG_TAKEN');
    throw err;
  }
}

async function update(id, body) {
  const existing = await blogPostRepository.findById(id);
  if (!existing) throw AppError.notFound('Post not found');
  const fields = toColumns(body, existing);
  try {
    return present(await blogPostRepository.update(id, fields), { withContent: true });
  } catch (err) {
    if (isUniqueViolation(err)) throw AppError.conflict(`Another post already uses the address "${fields.slug}".`, 'SLUG_TAKEN');
    throw err;
  }
}

async function remove(id) {
  const removed = await blogPostRepository.remove(id);
  if (!removed) throw AppError.notFound('Post not found');
}

async function adminList() {
  return (await blogPostRepository.listAll()).map((row) => present(row));
}

async function adminGet(id) {
  const row = await blogPostRepository.findById(id);
  if (!row) throw AppError.notFound('Post not found');
  return present(row, { withContent: true });
}

async function publicList({ page, pageSize }) {
  const { rows, total } = await blogPostRepository.listLive({ limit: pageSize, offset: (page - 1) * pageSize });
  return { posts: rows.map((row) => present(row)), page, pageSize, total };
}

async function publicGet(slug) {
  const row = await blogPostRepository.findLiveBySlug(slug);
  if (!row) throw AppError.notFound('Post not found');
  const related = await blogPostRepository.listRelated(slug);
  return { post: present(row, { withContent: true }), related: related.map((r) => present(r)) };
}

module.exports = { slugify, readingTimeMinutes, create, update, remove, adminList, adminGet, publicList, publicGet, MIN_PUBLISH_CHARS };
