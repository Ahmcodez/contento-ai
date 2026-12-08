// The admin panel is for you only: keep it out of search results and out of the sitemap.
export const metadata = {
  title: 'Admin',
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminLayout({ children }) {
  return <div className="min-h-screen bg-white">{children}</div>;
}
