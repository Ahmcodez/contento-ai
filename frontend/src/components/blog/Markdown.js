import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { makeIdAllocator } from '@/lib/blog';

/** The text inside a heading, whatever formatting is in it. */
function textOf(children) {
  if (typeof children === 'string') return children;
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (children && children.props) return textOf(children.props.children);
  return '';
}

/**
 * Renders an article. Raw HTML in the Markdown is NOT rendered (react-markdown escapes it), and
 * link addresses are checked by the library, so nothing typed into the admin panel can inject a
 * script into a page. Headings get ids so the table of contents can link to them.
 */
export default function Markdown({ children }) {
  const nextId = makeIdAllocator(); // fresh per render: ids come out in the same order as the contents list
  const components = {
    h2: ({ children: c }) => (
      <h2 id={nextId(textOf(c))} className="mt-12 scroll-mt-24 font-jakarta text-2xl font-bold tracking-tight text-graphite sm:text-[28px]">
        {c}
      </h2>
    ),
    h3: ({ children: c }) => <h3 className="mt-8 font-jakarta text-xl font-semibold text-graphite">{c}</h3>,
    p: ({ children: c }) => <p className="mt-5 text-[17px] leading-[1.75] text-graphite/90">{c}</p>,
    ul: ({ children: c }) => <ul className="mt-5 list-disc space-y-2 pl-6 text-[17px] leading-[1.7] text-graphite/90 marker:text-steel">{c}</ul>,
    ol: ({ children: c }) => <ol className="mt-5 list-decimal space-y-2 pl-6 text-[17px] leading-[1.7] text-graphite/90 marker:font-semibold marker:text-steel">{c}</ol>,
    li: ({ children: c }) => <li className="pl-1">{c}</li>,
    strong: ({ children: c }) => <strong className="font-semibold text-graphite">{c}</strong>,
    blockquote: ({ children: c }) => <blockquote className="mt-6 border-l-4 border-accent-violet/50 bg-mist/40 px-5 py-1 text-graphite/80">{c}</blockquote>,
    hr: () => <hr className="my-10 border-mist" />,
    a: ({ href = '', children: c }) => {
      const internal = href.startsWith('/') || href.startsWith('#');
      const cls = 'font-medium text-accent-violet underline decoration-accent-violet/30 underline-offset-2 hover:decoration-accent-violet';
      if (internal) {
        return (
          <Link href={href} className={cls}>
            {c}
          </Link>
        );
      }
      return (
        <a href={href} className={cls} target="_blank" rel="noopener noreferrer">
          {c}
        </a>
      );
    },
    img: ({ src, alt }) => (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt || ''} loading="lazy" className="mt-6 w-full rounded-lg border border-mist" />
    ),
    code: ({ children: c }) => <code className="rounded bg-mist/70 px-1.5 py-0.5 font-mono text-[0.9em] text-graphite">{c}</code>,
    pre: ({ children: c }) => <pre className="mt-5 overflow-x-auto rounded-lg bg-graphite p-4 font-mono text-sm text-white">{c}</pre>,
    table: ({ children: c }) => (
      <div className="mt-6 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[15px]">{c}</table>
      </div>
    ),
    th: ({ children: c }) => <th className="border-b-2 border-mist px-3 py-2 font-jakarta font-semibold text-graphite">{c}</th>,
    td: ({ children: c }) => <td className="border-b border-mist px-3 py-2 align-top text-graphite/90">{c}</td>,
  };
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {children || ''}
    </ReactMarkdown>
  );
}
