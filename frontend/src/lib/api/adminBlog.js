// The admin panel's calls to the blog admin API. Runs in the browser; the admin key goes in the
// X-Admin-Key header on every request and is never stored anywhere but the open tab (see AdminApp).
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export class AdminApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
  }
}

async function call(key, path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}/api/v1/admin/blog${path}`, {
      method,
      headers: { 'X-Admin-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new AdminApiError('Could not reach the server. Check your connection and that the API is running.', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) throw new AdminApiError('That admin key is not right.', 401);
    const detail = Array.isArray(data?.error?.detail) ? ` (${data.error.detail.map((d) => `${d.path}: ${d.message}`).join('; ')})` : '';
    throw new AdminApiError(`${data?.error?.message || 'Something went wrong.'}${detail}`, res.status);
  }
  return data;
}

export const listPosts = (key) => call(key, '/posts');
export const getPost = (key, id) => call(key, `/posts/${id}`);
export const createPost = (key, post) => call(key, '/posts', { method: 'POST', body: post });
export const updatePost = (key, id, post) => call(key, `/posts/${id}`, { method: 'PUT', body: post });
export const deletePost = (key, id) => call(key, `/posts/${id}`, { method: 'DELETE' });
