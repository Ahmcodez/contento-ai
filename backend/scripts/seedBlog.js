#!/usr/bin/env node
/**
 * Loads the articles in backend/content/blog/*.md into the blog.
 *
 *   npm run seed:blog            adds posts that are not in the database yet (existing ones are left alone,
 *                                so edits made in the admin panel are never overwritten)
 *   npm run seed:blog -- --force replaces the text of existing posts with the files
 *   npm run seed:blog -- --draft adds them as drafts to review first, instead of publishing
 *
 * Each file starts with a short header between --- lines (title, slug, excerpt, metaTitle,
 * metaDescription, primaryKeyword, keywords) followed by the article in Markdown.
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db/client');
const blogService = require('../src/services/blog.service');
const blogPostRepository = require('../src/repositories/blogPost.repository');

const DIR = path.join(__dirname, '..', 'content', 'blog');

function parseFile(file) {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8');
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`${file}: missing the --- header`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  for (const required of ['title', 'slug', 'excerpt']) {
    if (!meta[required]) throw new Error(`${file}: header is missing "${required}"`);
  }
  return { meta, contentMd: match[2].trim() };
}

async function main() {
  const force = process.argv.includes('--force');
  const asDraft = process.argv.includes('--draft');
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).sort();
  const now = Date.now();
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const [index, file] of files.entries()) {
    const { meta, contentMd } = parseFile(file);
    const body = {
      title: meta.title,
      slug: meta.slug,
      excerpt: meta.excerpt,
      contentMd,
      metaTitle: meta.metaTitle || null,
      metaDescription: meta.metaDescription || null,
      primaryKeyword: meta.primaryKeyword || null,
      keywords: (meta.keywords || '').split(',').map((k) => k.trim()).filter(Boolean),
      coverImageUrl: null,
      coverImageAlt: null,
      authorName: meta.author || 'The Contento Team',
      status: asDraft ? 'draft' : 'published',
      // The first file is the newest, one minute apart, so the list reads in file order.
      publishedAt: asDraft ? '' : new Date(now - index * 60 * 1000).toISOString(),
    };

    const existing = await blogPostRepository.findBySlug(meta.slug);
    if (!existing) {
      await blogService.create(body);
      added += 1;
      console.log(`added    ${meta.slug}`);
    } else if (force) {
      // Keep the date it was first published; only the text is replaced.
      await blogService.update(existing.id, { ...body, publishedAt: existing.published_at ? new Date(existing.published_at).toISOString() : body.publishedAt });
      updated += 1;
      console.log(`updated  ${meta.slug}`);
    } else {
      skipped += 1;
      console.log(`skipped  ${meta.slug} (already there; use --force to replace it)`);
    }
  }
  console.log(`\nDone: ${added} added, ${updated} updated, ${skipped} skipped.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
