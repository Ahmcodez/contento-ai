# Blog, admin panel and SEO

How the blog works, how to publish, and what to do to give the site a fair chance in search. Read the
"What to expect" part first: it is the honest one.

## What to expect

Nobody can promise a first-page ranking, and the terms this site wants are among the hardest on the
internet. The results for "long video to short video" are held by Adobe, VEED, HeyGen, OpusClip and
CapCut; "youtube video downloader" is dominated by long-established tool sites and one reviewer
notes that these tools go against YouTube's terms. A new domain with no links will not outrank them
for those head terms for a long time, if ever. What is realistic:

1. **Be technically clean** (done here): fast server-rendered pages, one H1, titles and descriptions
   that fit, canonical URLs, structured data, a sitemap, internal links.
2. **Win the narrower searches first.** "How to convert a horizontal video to vertical without
   cropping", "how long should YouTube Shorts be", "turn a YouTube video into Shorts" are specific
   questions with fewer, weaker competitors. Rankings there build the site's authority.
3. **Keep publishing useful, accurate guides** (one or two a week for months beats twenty at once).
4. **Earn links.** This is the biggest factor and nothing in the code can do it. See below.
5. **Give it time.** New sites commonly take months to show movement.

I could not see search volumes or rankings (no SEO data tool is available here), so the keyword map
below comes from what search results show for these phrases, not from volume numbers.

## Publishing a post

1. Set `ADMIN_API_KEY` on the API server (a long random string; the admin panel is off without it).
2. Open `https://your-site/admin` and enter the key. It is kept only in that browser tab.
3. **New post** → write in Markdown. The checklist on the right shows what is still missing.
4. **Publish** goes live right away (the public pages refresh within about five minutes). Choose a
   **publish date in the future** and press Publish to schedule it: it appears by itself at that time.
   **Save draft** keeps it private; saving a published post as a draft takes it down.
5. A post needs an excerpt and at least 300 characters to be published (drafts can be rough).

Markdown that works: `## Heading` (the table of contents is built from these), `**bold**`,
`[text](/page)` links, `![describe the image](https://...)`, `- lists`, `1. numbered lists`, and tables.
Raw HTML is not rendered, on purpose.

### Loading the first articles

Seven articles are in `backend/content/blog/`. After the migration runs, load them once:

```
cd backend && npm run seed:blog        # adds any that are missing, never overwrites your edits
npm run seed:blog -- --draft           # add them as drafts to review first
npm run seed:blog -- --force           # replace existing posts with the file text
```

## How the pieces fit

- Table `blog_posts` (migration `20261201100000`). Visible to the public only when `status =
  'published'` AND `published_at <= now()`; that single rule is also how scheduling works.
- Public API: `GET /api/v1/blog/posts?page=&pageSize=` and `GET /api/v1/blog/posts/:slug`.
- Admin API (header `X-Admin-Key`, rate limited): `GET/POST /api/v1/admin/blog/posts`,
  `GET/PUT/DELETE /api/v1/admin/blog/posts/:id`.
- Pages: `/blog`, `/blog/[slug]`, `/admin` (noindex, disallowed in `robots.txt`, not in the sitemap).
- The website reads the API on the server (`API_INTERNAL_URL` if it should use a private address,
  otherwise `NEXT_PUBLIC_API_URL`) and caches for five minutes. `/sitemap.xml` is built on request and
  lists every live post.
- Build the frontend with the API reachable if you can, so the home page's "From the blog" section is
  in the first build; if not, it appears at the first refresh after five minutes.

## Before launch (these need you)

- [ ] Set `NEXT_PUBLIC_SITE_URL` to the real domain. It is a placeholder (`https://contento.example`)
      until you do, and every canonical URL, the sitemap and the structured data use it.
- [ ] Set `ADMIN_API_KEY`, then run `npm run seed:blog`.
- [ ] Add the site to **Google Search Console** and **Bing Webmaster Tools**, and submit
      `https://your-site/sitemap.xml`. Without this you are waiting for crawlers to find you.
- [ ] Add a cover image (1200 x 630) to each post in the admin panel; it improves how links look when
      shared and lifts click-through. None is set yet.
- [ ] Set a real `NEXT_PUBLIC_CONTACT_EMAIL` and have a lawyer read `/acceptable-use` (see
      `PUBLIC_DOWNLOADER.md`). A downloader that ranks well also attracts takedown requests.

## Keyword map (from what search results show)

| Page | Targets |
|---|---|
| Home | AI video clipper, long video to short clips, Shorts / Reels / TikTok clips |
| /blog/turn-long-videos-into-short-clips | long form video to short form, turn long videos into short clips, podcast clips |
| /blog/clip-youtube-video-into-shorts | youtube video clipping, turn a YouTube video into Shorts |
| /blog/find-viral-moments-in-long-videos | viral clipping, viral clip maker, find viral moments |
| /blog/how-long-should-shorts-reels-tiktok-be | how long should youtube shorts be, Reels length, TikTok length |
| /blog/horizontal-to-vertical-video-without-cropping | convert horizontal video to vertical, 16:9 to 9:16 |
| /blog/repurpose-video-into-blog-linkedin-x-posts | content repurposing, video to blog post, content generation |
| /blog/download-youtube-videos-legally | youtube video downloader, download youtube video, youtube to mp4 |
| /video-downloader, /youtube-video-downloader, ... | video downloader, YouTube / TikTok / Vimeo downloader |

Ideas for the next posts (each is a narrower question with a real answer): *add captions to Shorts*,
*how to clip a podcast for social media*, *best time to post Shorts* (only with real data), *Opus Clip
alternatives* (only with facts you have checked yourself), *YouTube to MP3 and what it can legally be
used for*, *how to write a hook for a short video*.

## Getting links (the part code cannot do)

- Share each guide where the question is actually asked (relevant subreddits, creator communities,
  Indie Hackers, your own social accounts), as an answer, not as an advert.
- Contribute to roundups and podcasts in the creator-tools space.
- Make something worth linking to: a free tool (the downloader is one), a data point, a template.
- Do not buy links or use link networks; they put the whole site at risk.

## Keeping the content honest

Search engines and readers both reward accurate pages. Do not add claims the product does not meet
(no "4K", "no watermark", "100% safe" unless it is true), keep platform limits current (they change;
the length guide says so and should be re-checked), and avoid statistics you cannot source.
