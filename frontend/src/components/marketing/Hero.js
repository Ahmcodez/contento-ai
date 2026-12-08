import Link from 'next/link';
import Button from '@/components/ui/Button';

// What the product really does, in the words people search for. Keep every line true: this sits
// right under the headline and is the first thing a visitor (and a search engine) reads.
const HIGHLIGHTS = [
  { title: 'Finds the strongest moments', body: 'The AI reads the transcript and picks clips that open on a hook and end on a finished thought, spread across the whole video.' },
  { title: 'Keeps the whole frame', body: 'Landscape video is fitted into vertical 9:16 without cropping off the sides, so nobody on screen gets cut out.' },
  { title: 'Captions and copy included', body: 'Every clip gets burned-in captions, and you also get a blog post and social posts written from the same video.' },
];

export default function Hero() {
  return (
    <section className="relative bg-ice-hero px-6 pb-24 pt-20 sm:pt-28">
      <div className="mx-auto max-w-4xl text-center">
        <h1 className="font-jakarta text-5xl font-extrabold leading-[1.08] tracking-tight text-graphite sm:text-6xl">
          Turn long videos into <span className="text-gradient-brand">short clips</span> with AI
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-steel sm:text-xl">
          Upload a podcast, interview or YouTube video and the AI video clipper finds the best moments, cuts them into captioned
          Shorts, Reels and TikToks, and writes your blog post and social copy too, all based on what was actually said.
        </p>

        {/* Integrated upload/start bar */}
        <div className="mx-auto mt-9 flex max-w-2xl flex-col gap-2 rounded-[28px] border border-mist bg-white p-2 shadow-sm sm:flex-row sm:items-center sm:rounded-full">
          <input
            type="text"
            placeholder="Drop a video file to get started"
            className="w-full flex-1 rounded-full bg-transparent px-5 py-3 text-sm text-graphite placeholder:text-steel/70 focus:outline-none"
          />
          <div className="flex gap-2 px-1 pb-1 sm:px-0 sm:pb-0">
            <Link href="/signup" className="flex-1 sm:flex-none">
              <Button variant="gradientPill" size="lg" className="w-full sm:w-auto">
                Try for free
              </Button>
            </Link>
            <Link href="/signup" className="hidden sm:block">
              <Button variant="outlinePill" size="lg">
                Upload files
              </Button>
            </Link>
          </div>
        </div>
        <p className="mt-3 text-xs text-steel">No credit card required · Free plan available</p>

        <ul className="mx-auto mt-14 grid max-w-4xl gap-4 text-left sm:grid-cols-3">
          {HIGHLIGHTS.map((item) => (
            <li key={item.title} className="rounded-2xl border border-mist bg-white p-5 shadow-sm">
              <h2 className="font-jakarta text-base font-bold text-graphite">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-steel">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
