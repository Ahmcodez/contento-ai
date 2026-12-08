import { SITE_URL, SITE_NAME } from '@/lib/siteConfig';

export const absoluteUrl = (path) => `${SITE_URL}${path}`;

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** Text -> an id usable in a link ("Step 1: Pick a hook" -> "step-1-pick-a-hook"). */
export function headingSlug(text) {
  return String(text)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Gives each heading an id that is unique on the page. The table of contents and the rendered
 * headings each make a fresh one and walk the headings in the same order, so they always agree.
 */
export function makeIdAllocator() {
  const seen = new Map();
  return (text) => {
    const base = headingSlug(text) || 'section';
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  };
}

/** The "## " headings of a Markdown article, for the table of contents. Ignores code blocks. */
export function extractHeadings(markdown) {
  const nextId = makeIdAllocator();
  const headings = [];
  let inCode = false;
  for (const line of String(markdown || '').split('\n')) {
    if (/^```/.test(line.trim())) inCode = !inCode;
    if (inCode) continue;
    const match = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      const text = match[1].replace(/[*_`]/g, '');
      headings.push({ text, id: nextId(text) });
    }
  }
  return headings;
}

/** JSON-LD must never be able to close its own <script> tag, whatever the article text contains. */
export const safeJson = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

export function breadcrumbJsonLd(trail) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, item: absoluteUrl(item.path) })),
  };
}

export function articleJsonLd(post) {
  const url = absoluteUrl(`/blog/${post.slug}`);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.metaDescription || post.excerpt,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { '@type': 'Organization', name: post.authorName || SITE_NAME, url: SITE_URL },
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    inLanguage: 'en',
  };
  if (post.coverImageUrl) data.image = [post.coverImageUrl];
  if (post.keywords && post.keywords.length > 0) data.keywords = post.keywords.join(', ');
  return data;
}

/** <title>, description and social tags for a post, from the fields the admin panel fills in. */
export function postMetadata(post) {
  const title = post.metaTitle || post.title;
  const description = post.metaDescription || post.excerpt;
  const path = `/blog/${post.slug}`;
  // A search title written in the admin panel is used exactly as written (the checklist there counts
  // its characters). Only an automatic title gets the site name added, and only if it still fits:
  // Google cuts titles off at roughly 60 characters.
  const branded = `${title} | ${SITE_NAME}`;
  const tabTitle = post.metaTitle || title.includes(SITE_NAME) || branded.length > 65 ? title : branded;
  return {
    title: { absolute: tabTitle },
    description,
    keywords: post.keywords && post.keywords.length > 0 ? post.keywords : undefined,
    alternates: { canonical: path },
    authors: [{ name: post.authorName }],
    openGraph: {
      type: 'article',
      url: path,
      title,
      description,
      siteName: SITE_NAME,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [post.authorName],
      tags: post.keywords && post.keywords.length > 0 ? post.keywords : undefined,
      images: post.coverImageUrl ? [{ url: post.coverImageUrl, alt: post.coverImageAlt || post.title }] : undefined,
    },
    twitter: { card: post.coverImageUrl ? 'summary_large_image' : 'summary', title, description },
  };
}
