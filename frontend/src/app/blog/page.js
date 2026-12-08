import Link from 'next/link';
import MarketingNav from '@/components/layout/MarketingNav';
import Footer from '@/components/layout/Footer';
import PostCard from '@/components/blog/PostCard';
import { fetchPosts } from '@/lib/api/blog';
import { absoluteUrl, breadcrumbJsonLd, safeJson } from '@/lib/blog';
import { SITE_NAME } from '@/lib/siteConfig';

const PAGE_SIZE = 12;
// The posts come from the API; show a fresh list every few minutes rather than only at build time.
export const revalidate = 300;

const TITLE = 'Video Clipping & Short-Form Video Guides';
const DESCRIPTION =
  'Practical guides on turning long videos into Shorts, Reels and TikToks: how to clip YouTube videos, find the moments that go viral, keep the whole frame in vertical video, and repurpose one video into everything.';

export async function generateMetadata({ searchParams }) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  return {
    title: page > 1 ? `${TITLE} (page ${page})` : TITLE,
    description: DESCRIPTION,
    alternates: { canonical: page > 1 ? `/blog?page=${page}` : '/blog' },
    openGraph: { type: 'website', url: '/blog', title: `${TITLE} | ${SITE_NAME}`, description: DESCRIPTION },
  };
}

export default async function BlogIndex({ searchParams }) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const { posts, total, unavailable } = await fetchPosts({ page, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const jsonLd = [
    breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
    ]),
    {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: TITLE,
      description: DESCRIPTION,
      url: absoluteUrl('/blog'),
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: posts.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: absoluteUrl(`/blog/${p.slug}`), name: p.title })),
      },
    },
  ];

  return (
    <>
      <MarketingNav />
      <main className="mx-auto max-w-6xl px-6 py-14">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(jsonLd) }} />
        <header className="max-w-3xl">
          <p className="text-[12px] font-medium uppercase tracking-wide text-steel">The Contento blog</p>
          <h1 className="mt-2 font-jakarta text-4xl font-extrabold tracking-tight text-graphite sm:text-5xl">Turn long videos into short clips that get watched</h1>
          <p className="mt-4 text-lg leading-relaxed text-steel">{DESCRIPTION}</p>
        </header>

        {posts.length === 0 ? (
          <p className="mt-14 rounded-lg border border-dashed border-mist p-10 text-center text-steel">
            {unavailable ? 'The blog is taking a moment to load. Please try again shortly.' : 'New guides are on the way. In the meantime, try the '}
            {!unavailable && (
              <Link href="/video-downloader" className="font-medium text-accent-violet underline">
                free video downloader
              </Link>
            )}
            {!unavailable && '.'}
          </p>
        ) : (
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post, i) => (
              <PostCard key={post.id} post={post} featured={i === 0} />
            ))}
          </div>
        )}

        {pages > 1 && (
          <nav aria-label="Blog pages" className="mt-12 flex items-center justify-center gap-4 text-sm">
            {page > 1 && (
              <Link href={page === 2 ? '/blog' : `/blog?page=${page - 1}`} rel="prev" className="font-medium text-accent-violet">
                ← Newer
              </Link>
            )}
            <span className="text-steel">
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link href={`/blog?page=${page + 1}`} rel="next" className="font-medium text-accent-violet">
                Older →
              </Link>
            )}
          </nav>
        )}
      </main>
      <Footer />
    </>
  );
}
