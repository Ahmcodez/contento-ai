import Link from 'next/link';
import Button from '@/components/ui/Button';

export default function MarketingNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-mist bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="font-jakarta text-lg font-bold tracking-tight text-graphite">
          Contento
        </Link>
        <nav className="hidden items-center gap-8 font-jakarta text-sm text-steel md:flex">
          <Link href="/#how-it-works" className="hover:text-graphite">
            How it works
          </Link>
          <Link href="/#why-us" className="hover:text-graphite">
            Why Contento
          </Link>
          <Link href="/video-downloader" className="hover:text-graphite">
            Free video downloader
          </Link>
          <Link href="/blog" className="hover:text-graphite">
            Blog
          </Link>
          <Link href="/#pricing" className="hover:text-graphite">
            Pricing
          </Link>
        </nav>
        <div className="flex items-center gap-3">
          {/* Phones: the section links above are hidden, so give them a menu (no script needed). */}
          <details className="relative md:hidden">
            <summary className="flex h-9 cursor-pointer list-none items-center rounded-lg border border-mist px-3 font-jakarta text-sm text-graphite [&::-webkit-details-marker]:hidden">
              Menu
            </summary>
            <div className="absolute right-0 top-11 z-40 flex w-56 flex-col gap-1 rounded-xl border border-mist bg-white p-2 font-jakarta text-sm text-graphite shadow-lg">
              <Link href="/blog" className="rounded-lg px-3 py-2 hover:bg-mist/50">Blog</Link>
              <Link href="/video-downloader" className="rounded-lg px-3 py-2 hover:bg-mist/50">Free video downloader</Link>
              <Link href="/#how-it-works" className="rounded-lg px-3 py-2 hover:bg-mist/50">How it works</Link>
              <Link href="/#pricing" className="rounded-lg px-3 py-2 hover:bg-mist/50">Pricing</Link>
            </div>
          </details>
          <Link href="/login" className="font-jakarta text-sm text-steel hover:text-graphite">
            Log in
          </Link>
          <Link href="/signup">
            <Button variant="gradientPill" size="sm">
              Start free
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}
