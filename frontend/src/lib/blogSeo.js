/**
 * A checklist for a post, shown beside the editor, so every post (this year's and the ones written
 * later) gets the same on-page checks. These are widely used rules of thumb, not a ranking
 * guarantee: they catch the common misses (no keyword in the title, a meta description that gets
 * cut off, a thin article, no internal links), and nothing more.
 */
const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;
const norm = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export function seoChecks(post) {
  const title = (post.metaTitle || post.title || '').trim();
  const description = (post.metaDescription || '').trim();
  const keyword = norm(post.primaryKeyword);
  const body = post.contentMd || '';
  const words = wordCount(body);
  const firstWords = norm(body.split(/\s+/).slice(0, 100).join(' '));
  const h2s = body.split('\n').filter((l) => /^##\s+/.test(l)).map((l) => norm(l.replace(/^##\s+/, '')));
  const links = [...body.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
  const internalLinks = links.filter((href) => href.startsWith('/')).length;
  const externalLinks = links.filter((href) => /^https?:\/\//.test(href)).length;
  const images = [...body.matchAll(/!\[([^\]]*)\]\([^)]+\)/g)];
  const slugAsText = norm((post.slug || '').replace(/-/g, ' '));

  const checks = [
    { id: 'title-length', ok: title.length >= 30 && title.length <= 65, label: `Search title is ${title.length} characters`, tip: 'Aim for 30 to 65 so Google shows all of it.' },
    { id: 'desc-length', ok: description.length >= 120 && description.length <= 160, label: `Meta description is ${description.length} characters`, tip: 'Write one of 120 to 160 characters: it is the text under your link in search results.' },
    { id: 'excerpt', ok: (post.excerpt || '').trim().length >= 80, label: 'Excerpt is filled in', tip: 'A one or two sentence summary (80+ characters). It shows on the blog list and under the headline.' },
    { id: 'keyword-set', ok: keyword.length > 0, label: 'Primary keyword chosen', tip: 'The phrase this post should rank for, for example "turn youtube video into shorts".' },
  ];
  if (keyword) {
    checks.push(
      { id: 'kw-title', ok: norm(title).includes(keyword) || norm(post.title).includes(keyword), label: 'Keyword is in the title', tip: 'Put the phrase in the title, ideally near the start.' },
      { id: 'kw-slug', ok: slugAsText.includes(keyword), label: 'Keyword is in the web address', tip: 'Use the phrase in the address (hyphenated).' },
      { id: 'kw-desc', ok: norm(description).includes(keyword), label: 'Keyword is in the meta description', tip: 'Use the phrase naturally once.' },
      { id: 'kw-intro', ok: firstWords.includes(keyword), label: 'Keyword is in the first 100 words', tip: 'Say what the post is about, in the reader’s words, straight away.' },
      { id: 'kw-h2', ok: h2s.some((h) => h.includes(keyword)), label: 'Keyword is in at least one ## heading', tip: 'One subheading with the phrase (or a close variant) helps.' },
    );
  }
  checks.push(
    { id: 'words', ok: words >= 900, label: `${words} words`, tip: 'Guides that rank for competitive searches are usually 1,200+ words. Do not pad: add the step, example or answer that is missing.' },
    { id: 'h2s', ok: h2s.length >= 3, label: `${h2s.length} ## sections`, tip: 'Break the post into at least three sections with ## headings. They become the table of contents.' },
    { id: 'internal', ok: internalLinks >= 2, label: `${internalLinks} internal links`, tip: 'Link to at least two other pages of your site, like [the video downloader](/video-downloader) or another post.' },
    { id: 'external', ok: externalLinks >= 1, label: `${externalLinks} outside links`, tip: 'Link to one trustworthy outside source when you state a fact or a limit.' },
    { id: 'cover', ok: !post.coverImageUrl || (post.coverImageAlt || '').trim().length > 0, label: 'Cover image has alt text', tip: 'Describe the image in a few words (it is read aloud and read by search engines).' },
    { id: 'img-alt', ok: images.every((m) => m[1].trim().length > 0), label: 'Every image in the text has alt text', tip: 'Write ![what the image shows](https://...) with the description inside the brackets.' },
  );
  const passed = checks.filter((c) => c.ok).length;
  return { checks, passed, total: checks.length, words };
}
