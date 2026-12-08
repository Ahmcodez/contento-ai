import Link from 'next/link';
import { formatDate } from '@/lib/blog';

/** One post in a list. The whole card is a single link, so the title is the anchor text search engines read. */
export default function PostCard({ post, featured = false }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-mist bg-white transition-shadow hover:shadow-md">
      {post.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.coverImageUrl} alt={post.coverImageAlt || ''} loading={featured ? 'eager' : 'lazy'} width="1200" height="630" className="aspect-[1200/630] w-full object-cover" />
      )}
      <div className="flex flex-1 flex-col p-6">
        <p className="text-[12px] font-medium uppercase tracking-wide text-steel">
          <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time> · {post.readingTimeMinutes} min read
        </p>
        <h2 className="mt-2 font-jakarta text-xl font-bold leading-snug tracking-tight text-graphite">
          <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0 hover:text-accent-violet">
            {post.title}
          </Link>
        </h2>
        <p className="mt-3 flex-1 text-[15px] leading-relaxed text-steel">{post.excerpt}</p>
        <span className="mt-4 text-sm font-medium text-accent-violet">Read the guide →</span>
      </div>
    </article>
  );
}
