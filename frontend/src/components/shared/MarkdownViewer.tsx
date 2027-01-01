/**
 * MarkdownViewer — renders a markdown string as styled HTML.
 *
 * Uses react-markdown + remark-gfm (GFM: tables, strikethrough, task lists,
 * autolinks). All element styles use design-system Tailwind tokens so the
 * component respects the dark/light theme without any inline styles.
 *
 * Usage:
 *   <MarkdownViewer content="# Hello\n\nWorld" />
 *   <MarkdownViewer content={md} className="max-h-96 overflow-y-auto" />
 *   <MarkdownViewer content={comment.text} variant="comment" />
 */

import React, { Component, createContext, memo, useContext } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';
import { keepLines, onlyWrittenCells, tellLines } from '@/utils/markdownPlugins';

interface MarkdownViewerProps {
  /** The raw markdown string to render. */
  content: string;
  /** Extra classes applied to the wrapper div. */
  className?: string;
  /**
   * Rendering variant:
   * - "default": compact styles (text-sm, leading-relaxed) — for previews/panels.
   * - "prose": comfortable reading styles (text-base, leading-[1.7]) — for the document reader.
   * - "comment": what people and agents write on an issue. It takes the colour of the text around
   *   it, keeps every line, and shows no images, whatever `allowImages` says.
   */
  variant?: 'default' | 'prose' | 'comment';
  /**
   * When false, Markdown images render as a link to the image (its alt text, or
   * the URL) and nothing is fetched: for untrusted text, where an image could
   * make the reader's browser request any address.
   */
  allowImages?: boolean;
  /** Each piece of text says its line in `data-line`. */
  withLines?: boolean;
}

const LINK_CLASS = 'text-primary underline underline-offset-2 hover:text-primary-hover transition-colors duration-fast';

/** True inside a rendered link: a link must not hold another one. */
const InsideLink = createContext(false);

/** True inside a fenced block, which already has the box that code in a line draws around itself. */
const InsideBlock = createContext(false);

/** Code: in a line, a pill of the size `inlineSize`; in a fenced block, only its letter. */
function Code({ children, className = '', inlineSize = 'text-xs' }: { children?: React.ReactNode; className?: string; inlineSize?: string }) {
  const insideBlock = useContext(InsideBlock);
  return (
    <code className={insideBlock
      ? `${className} text-xs font-mono text-text-primary`
      : `px-1.5 py-0.5 rounded-xs bg-surface-variant border border-border/60 ${inlineSize} font-mono text-primary`}
    >
      {children}
    </code>
  );
}

/**
 * Element-level renderers that translate markdown AST nodes to Tailwind-
 * styled HTML. Every colour and spacing value comes from a design token.
 */
const components: Components = {
  // ── Block elements ─────────────────────────────────────────────────────

  h1: ({ children }) => (
    <h1 className="text-2xl font-bold text-text-primary mt-6 mb-3 pb-2 border-b border-border first:mt-0">
      {children}
    </h1>
  ),

  h2: ({ children }) => (
    <h2 className="text-xl font-semibold text-text-primary mt-5 mb-2 pb-1 border-b border-border/60">
      {children}
    </h2>
  ),

  h3: ({ children }) => (
    <h3 className="text-lg font-semibold text-text-primary mt-4 mb-2">
      {children}
    </h3>
  ),

  h4: ({ children }) => (
    <h4 className="text-base font-semibold text-text-primary mt-3 mb-1">
      {children}
    </h4>
  ),

  h5: ({ children }) => (
    <h5 className="text-sm font-semibold text-text-secondary mt-3 mb-1">
      {children}
    </h5>
  ),

  h6: ({ children }) => (
    <h6 className="text-xs font-semibold text-text-disabled uppercase tracking-wide mt-3 mb-1">
      {children}
    </h6>
  ),

  p: ({ children }) => (
    <p className="text-sm text-text-primary leading-relaxed mb-3 last:mb-0">
      {children}
    </p>
  ),

  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-primary/50 pl-4 py-1 my-3 bg-primary-container/30 rounded-r-md text-text-secondary italic [&>p]:mb-0">
      {children}
    </blockquote>
  ),

  // ── Lists ──────────────────────────────────────────────────────────────

  ul: ({ children }) => (
    <ul className="list-disc list-outside pl-5 mb-3 space-y-1 text-sm text-text-primary">
      {children}
    </ul>
  ),

  ol: ({ children }) => (
    <ol className="list-decimal list-outside pl-5 mb-3 space-y-1 text-sm text-text-primary">
      {children}
    </ol>
  ),

  li: ({ children }) => (
    <li className="leading-relaxed pl-1">{children}</li>
  ),

  // ── Code ───────────────────────────────────────────────────────────────

  /** Fenced code blocks — uses mono font + surface-variant bg */
  pre: ({ children }) => (
    <pre className="bg-surface-variant border border-border rounded-md p-4 my-3 overflow-x-auto text-sm font-mono text-text-primary whitespace-pre leading-relaxed">
      <InsideBlock value>{children}</InsideBlock>
    </pre>
  ),

  code: ({ children, className }) => <Code className={className}>{children}</Code>,

  // ── Table (GFM) ────────────────────────────────────────────────────────

  table: ({ children }) => (
    <div className="overflow-x-auto my-3 rounded-md border border-border overflow-hidden">
      <table className="w-full text-sm border-collapse">
        {children}
      </table>
    </div>
  ),

  thead: ({ children }) => (
    <thead className="bg-surface-variant">{children}</thead>
  ),

  tbody: ({ children }) => (
    <tbody>{children}</tbody>
  ),

  tr: ({ children }) => (
    <tr className="border-t border-border hover:bg-surface-variant/50 transition-colors duration-fast">
      {children}
    </tr>
  ),

  th: ({ children }) => (
    <th className="px-3 py-2 text-left font-semibold text-text-secondary border-r border-border last:border-r-0">
      {children}
    </th>
  ),

  td: ({ children }) => (
    <td className="px-3 py-2 text-text-primary border-r border-border/40 last:border-r-0">
      {children}
    </td>
  ),

  // ── Inline elements ────────────────────────────────────────────────────

  a: ({ href, children }) => {
    // Nothing in the text has an id to go to: a link within it, as that of a footnote, is its text.
    if (href?.startsWith('#')) return <>{children}</>;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={LINK_CLASS}
      >
        <InsideLink value>{children}</InsideLink>
      </a>
    );
  },

  strong: ({ children }) => (
    <strong className="font-semibold text-text-primary">{children}</strong>
  ),

  em: ({ children }) => (
    <em className="italic text-text-secondary">{children}</em>
  ),

  del: ({ children }) => (
    <del className="line-through text-text-disabled">{children}</del>
  ),

  // ── Images ─────────────────────────────────────────────────────────────

  img: ({ src, alt }) => (
    <img
      src={src}
      alt={alt ?? ''}
      className="max-w-full h-auto rounded-md my-3 border border-border/60"
      loading="lazy"
    />
  ),

  // ── Horizontal rule ────────────────────────────────────────────────────

  hr: () => <hr className="border-t border-border my-4" />,

  // ── GFM task list checkbox ─────────────────────────────────────────────

  input: ({ type, checked, disabled }) => {
    if (type === 'checkbox') {
      return (
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          readOnly
          className="mr-2 rounded-xs accent-primary cursor-default"
        />
      );
    }
    return null;
  },
};

/** An image shown as a link to it, so nothing is requested until someone follows it. */
function ImageAsLink({ src, alt }: React.ComponentProps<'img'>) {
  const insideLink = useContext(InsideLink);
  const url = typeof src === 'string' ? src : '';
  const label = alt || url;
  // A badge such as [![build](…/b.svg)](…/run) is already a link: its label is enough.
  if (!url || insideLink) return <span>{label}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title={url} className={LINK_CLASS}>
      {label}
    </a>
  );
}

/**
 * Element-level renderers for prose variant — larger text and comfortable
 * line-height for long-form document reading.
 */
const proseComponents: Components = {
  ...components,

  p: ({ children }) => (
    <p className="text-base text-text-secondary leading-[1.7] mb-4 last:mb-0">
      {children}
    </p>
  ),

  // Inline code in prose: text-sm so it doesn't feel tiny next to text-base body.
  code: ({ children, className }) => <Code className={className} inlineSize="text-sm">{children}</Code>,

  ul: ({ children }) => (
    <ul className="list-disc list-outside pl-5 mb-4 space-y-1.5 text-base text-text-primary">
      {children}
    </ul>
  ),

  ol: ({ children }) => (
    <ol className="list-decimal list-outside pl-5 mb-4 space-y-1.5 text-base text-text-primary">
      {children}
    </ol>
  ),

  li: ({ children }) => (
    <li className="leading-[1.7] pl-1">{children}</li>
  ),
};

/** A heading in a comment: smaller than the title of the issue (22px), and under its sections, which are h3. */
const COMMENT_HEADING = 'mt-3 mb-1 first:mt-0 font-bold';
const MinorHeading = ({ children }: { children?: React.ReactNode }) => <h6 className={COMMENT_HEADING}>{children}</h6>;

/**
 * What may be wider than a comment scrolls inside its box, also with the keyboard: Safari does not
 * give the focus to a box only because it scrolls.
 */
function ScrollBox({ label, className = '', children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      tabIndex={0}
      className={`mb-2 last:mb-0 overflow-x-auto overscroll-x-contain rounded-note border border-border focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Element-level renderers for a comment: tight, with the colours of the text around it, since that
 * may be a box in amber. A cell of a table is wide enough to read, though the table gets wider than
 * the comment.
 */
const commentComponents: Components = {
  ...components,

  h1: ({ children }) => <h4 className={`${COMMENT_HEADING} text-base`}>{children}</h4>,
  h2: ({ children }) => <h5 className={`${COMMENT_HEADING} text-sm`}>{children}</h5>,
  h3: MinorHeading,
  h4: MinorHeading,
  h5: MinorHeading,
  h6: MinorHeading,

  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 mb-2 last:mb-0 space-y-0.5">{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="list-decimal pl-5 mb-2 last:mb-0 space-y-0.5">{children}</ol>,
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => <blockquote className="mb-2 last:mb-0 pl-3 border-l border-border">{children}</blockquote>,

  pre: ({ children }) => (
    <ScrollBox label="Code" className="bg-surface-variant">
      <pre className="w-max min-w-full px-3 py-2.5 whitespace-pre"><InsideBlock value>{children}</InsideBlock></pre>
    </ScrollBox>
  ),
  table: ({ children }) => (
    <ScrollBox label="Table"><table className="w-full border-collapse">{children}</table></ScrollBox>
  ),
  th: ({ children }) => <th className="min-w-32 px-2.5 py-1.5 text-left align-top font-semibold border-r border-border last:border-r-0">{children}</th>,
  td: ({ children }) => <td className="min-w-32 px-2.5 py-1.5 align-top border-r border-border last:border-r-0">{children}</td>,

  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => <del className="line-through">{children}</del>,
  img: ImageAsLink,
};

const VARIANTS = { default: components, prose: proseComponents, comment: commentComponents };

/**
 * A line that opens more lists and quotes, one inside another, than anyone needs. Reading them takes
 * longer the deeper they go: a comment of nothing else froze the page for seconds.
 */
const TOO_NESTED = /^(?:[ \t]*(?:>|[*+-][ \t]|\d{1,9}[.)][ \t])){50}/m;

/** Shows something else when the text overflows the parser, which would take the whole app down. */
class ReadBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Reading Markdown takes a while, and an issue has up to 200 comments: only what changes is read again. */
export const MarkdownViewer = memo(function MarkdownViewer({ content, className = '', variant = 'default', allowImages = true, withLines = false }: MarkdownViewerProps) {
  const isComment = variant === 'comment';
  const resolvedComponents = allowImages ? VARIANTS[variant] : { ...VARIANTS[variant], img: ImageAsLink };
  const asWritten = <p className="whitespace-pre-wrap break-words">{content}</p>;
  return (
    <div className={`markdown-viewer ${isComment ? 'text-field leading-normal break-words [&_a]:text-on-primary-container' : ''} ${className}`}>
      {TOO_NESTED.test(content) ? asWritten : (
        <ReadBoundary key={content} fallback={asWritten}>
          <ReactMarkdown
            remarkPlugins={isComment ? [remarkGfm, onlyWrittenCells, keepLines] : [remarkGfm, onlyWrittenCells]}
            rehypePlugins={withLines ? [tellLines] : []}
            components={resolvedComponents}
          >
            {content}
          </ReactMarkdown>
        </ReadBoundary>
      )}
    </div>
  );
});
