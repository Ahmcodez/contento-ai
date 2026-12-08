import '@fontsource/public-sans/400.css';
import '@fontsource/public-sans/500.css';
import '@fontsource/public-sans/600.css';
import '@fontsource/public-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './globals.css';

// TODO: set NEXT_PUBLIC_SITE_URL to the real production domain once
// live — everything below (canonical URLs, OG/Twitter image URLs, the
// sitemap) resolves relative to this.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://contento.example';
const SITE_NAME = 'Contento';
const SITE_TITLE = 'Contento: AI Video Clipper for Shorts, Reels & TikTok';
const SITE_DESCRIPTION =
  'Turn long videos into captioned Shorts, Reels and TikToks. AI finds the best moments, keeps the whole frame, and writes your blog and social posts.';

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s — ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    // TODO: add a real 1200x630 social preview image at
    // public/og-image.png once available — falls back to no image
    // until then rather than shipping a placeholder graphic to social
    // platforms.
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

// Organization + SoftwareApplication structured data (JSON-LD), read by
// search engines for rich results. Keep every claim here in sync with
// what's actually true — structured data that overstates the product
// (fake ratings, fake pricing) is a common spam pattern engines
// specifically watch for and penalize.
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, name: SITE_NAME, url: SITE_URL, publisher: { '@id': `${SITE_URL}/#organization` }, inLanguage: 'en' },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#app`,
      name: SITE_NAME,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web',
      description: SITE_DESCRIPTION,
      url: SITE_URL,
      // Only things the product really does.
      featureList: [
        'Turns long videos into short vertical clips',
        'Finds clips that start on a hook',
        'Keeps the whole picture in vertical clips without cropping',
        'Burned-in captions',
        'Writes a blog post and social media posts from the video',
        'Free online video downloader',
      ],
    },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {children}
      </body>
    </html>
  );
}
