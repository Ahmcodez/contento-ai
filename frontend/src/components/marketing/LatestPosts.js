import Link from 'next/link';
import PostCard from '@/components/blog/PostCard';
import { fetchPosts } from '@/lib/api/blog';

/** The newest guides, on the home page: real internal links from the strongest page to the articles. Renders nothing if there are none. */
export default async function LatestPosts() {
  const { posts } = await fetchPosts({ page: 1, pageSize: 3 });
  if (posts.length === 0) return null;
  return (
    <section aria-labelledby="latest-posts" className="bg-white px-6 py-20">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-steel">From the blog</p>
            <h2 id="latest-posts" className="mt-2 font-jakarta text-3xl font-extrabold tracking-tight text-graphite sm:text-4xl">
              Guides to clipping and repurposing video
            </h2>
          </div>
          <Link href="/blog" className="text-sm font-medium text-accent-violet underline">
            See all guides
          </Link>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      </div>
    </section>
  );
}
