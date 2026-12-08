// Reads the blog for the public pages. These run on the server (pages, sitemap), so they call the
// API directly: API_INTERNAL_URL if the server reaches the API on a private address, otherwise the
// public one. Results are cached for five minutes; a new post appears within that time.
const API_URL = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const REVALIDATE_SECONDS = 300;

async function getJson(path) {
  const res = await fetch(`${API_URL}${path}`, { next: { revalidate: REVALIDATE_SECONDS } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Blog API answered ${res.status} for ${path}`);
  return res.json();
}

/** One page of live posts. If the API is unreachable this returns an empty list instead of breaking the page. */
export async function fetchPosts({ page = 1, pageSize = 12 } = {}) {
  try {
    return (await getJson(`/api/v1/blog/posts?page=${page}&pageSize=${pageSize}`)) || { posts: [], page, pageSize, total: 0 };
  } catch {
    return { posts: [], page, pageSize, total: 0, unavailable: true };
  }
}

/** Every live post (for the sitemap), reading page after page. */
export async function fetchAllPosts() {
  const all = [];
  for (let page = 1; page <= 40; page += 1) {
    const data = await fetchPosts({ page, pageSize: 50 });
    all.push(...data.posts);
    if (all.length >= data.total || data.posts.length === 0) break;
  }
  return all;
}

/**
 * One post and a few others to read next. Returns null when there is no such live post (the page
 * then shows a real 404). Any other failure throws, so an API outage is never cached as "not found".
 */
export async function fetchPost(slug) {
  return getJson(`/api/v1/blog/posts/${encodeURIComponent(slug)}`);
}
