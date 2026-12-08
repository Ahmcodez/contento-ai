import { SITE_URL } from '@/lib/siteConfig';
import { DOWNLOADER_PAGES } from '@/lib/downloaderPages';
import { fetchAllPosts } from '@/lib/api/blog';

// Posts come from the API and change when you publish, so the sitemap is built on request (the
// post list underneath is cached for a few minutes) rather than frozen at build time.
export const dynamic = 'force-dynamic';

// Only public marketing content belongs here. Auth flows, the signed-in app and the admin panel are
// deliberately excluded, see robots.js. Pages are listed from the same data that renders them, so a
// new downloader page or a new blog post can't be shipped without being in the sitemap.
export default async function sitemap() {
  const now = new Date();
  const posts = await fetchAllPosts();
  const newestPost = posts.reduce((latest, p) => (new Date(p.updatedAt) > latest ? new Date(p.updatedAt) : latest), new Date(0));

  return [
    { url: SITE_URL, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/blog`, lastModified: posts.length > 0 ? newestPost : now, changeFrequency: 'weekly', priority: 0.9 },
    ...posts.map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      lastModified: new Date(post.updatedAt),
      changeFrequency: 'monthly',
      priority: 0.7,
    })),
    ...Object.values(DOWNLOADER_PAGES).map((page) => ({
      url: `${SITE_URL}${page.path}`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: page.path === '/video-downloader' ? 0.9 : 0.8,
    })),
    { url: `${SITE_URL}/acceptable-use`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
