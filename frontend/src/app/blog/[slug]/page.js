import Link from 'next/link';
import { notFound } from 'next/navigation';
import MarketingNav from '@/components/layout/MarketingNav';
import Footer from '@/components/layout/Footer';
import Markdown from '@/components/blog/Markdown';
import PostCard from '@/components/blog/PostCard';
import Button from '@/components/ui/Button';
import { fetchPost } from '@/lib/api/blog';
import { articleJsonLd, breadcrumbJsonLd, extractHeadings, formatDate, postMetadata, safeJson } from '@/lib/blog';

// Posts are generated on first visit and refreshed every few minutes, so a new or edited post goes
// live without redeploying the site.
export const revalidate = 300;

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const data = await fetchPost(slug);
  if (!data) return { title: 'Post not found', robots: { index: false } };
  return postMetadata(data.post);
}

export default async function BlogPost({ params }) {
  const { slug } = await params;
  const data = await fetchPost(slug);
  if (!data) notFound();
  const { post, related } = data;
  const headings = extractHeadings(post.contentMd);

  const jsonLd = [
    articleJsonLd(post),
    breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
      { name: post.title, path: `/blog/${post.slug}` },
    ]),
  ];

  return (
    <>
      <MarketingNav />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(jsonLd) }} />
        <article className="mx-auto max-w-3xl px-6 py-12">
          <nav aria-label="Breadcrumb" className="text-sm text-steel">
            <Link href="/" className="hover:text-graphite">
              Home
            </Link>
            <span className="mx-2">/</span>
            <Link href="/blog" className="hover:text-graphite">
              Blog
            </Link>
          </nav>

          <header className="mt-6">
            <h1 className="font-jakarta text-3xl font-extrabold leading-tight tracking-tight text-graphite sm:text-[42px] sm:leading-[1.15]">{post.title}</h1>
            <p className="mt-4 text-lg leading-relaxed text-steel">{post.excerpt}</p>
            <p className="mt-5 text-sm text-steel">
              By {post.authorName} · <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
              {post.updatedAt && post.updatedAt.slice(0, 10) !== post.publishedAt.slice(0, 10) && (
                <>
                  {' '}
                  · Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time>
                </>
              )}{' '}
              · {post.readingTimeMinutes} min read
            </p>
          </header>

          {post.coverImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.coverImageUrl} alt={post.coverImageAlt || post.title} width="1200" height="630" fetchPriority="high" className="mt-8 aspect-[1200/630] w-full rounded-xl border border-mist object-cover" />
          )}

          {headings.length >= 3 && (
            <nav aria-label="In this article" className="mt-8 rounded-xl border border-mist bg-mist/30 p-5">
              <p className="font-jakarta text-sm font-semibold text-graphite">In this article</p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] text-steel">
                {headings.map((h) => (
                  <li key={h.id}>
                    <a href={`#${h.id}`} className="hover:text-accent-violet">
                      {h.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <div className="mt-2">
            <Markdown>{post.contentMd}</Markdown>
          </div>

          <aside className="mt-14 rounded-2xl border border-mist bg-gradient-to-br from-white to-mist/40 p-8 text-center">
            <h2 className="font-jakarta text-2xl font-bold tracking-tight text-graphite">Turn your own long video into short clips</h2>
            <p className="mx-auto mt-3 max-w-xl text-steel">
              Upload a video or paste a link. Contento finds the strongest moments, keeps the whole frame, adds captions, and writes the blog and social posts too.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/signup">
                <Button variant="gradientPill">Start free</Button>
              </Link>
              <Link href="/video-downloader" className="text-sm font-medium text-accent-violet underline">
                Or try the free video downloader
              </Link>
            </div>
          </aside>
        </article>

        {related.length > 0 && (
          <section aria-labelledby="related-heading" className="border-t border-mist bg-mist/20 py-14">
            <div className="mx-auto max-w-6xl px-6">
              <h2 id="related-heading" className="font-jakarta text-2xl font-bold tracking-tight text-graphite">
                Keep reading
              </h2>
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {related.map((p) => (
                  <PostCard key={p.id} post={p} />
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
