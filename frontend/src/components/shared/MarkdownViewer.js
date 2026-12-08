import { jsx as _jsx } from "react/jsx-runtime";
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
 */
import { createContext, useContext } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
const LINK_CLASS = 'text-primary underline underline-offset-2 hover:text-primary-hover transition-colors duration-fast';
/** True inside a rendered link: a link must not hold another one. */
const InsideLink = createContext(false);
/**
 * Element-level renderers that translate markdown AST nodes to Tailwind-
 * styled HTML. Every colour and spacing value comes from a design token.
 */
const components = {
    // ── Block elements ─────────────────────────────────────────────────────
    h1: ({ children }) => (_jsx("h1", { className: "text-2xl font-bold text-text-primary mt-6 mb-3 pb-2 border-b border-border first:mt-0", children: children })),
    h2: ({ children }) => (_jsx("h2", { className: "text-xl font-semibold text-text-primary mt-5 mb-2 pb-1 border-b border-border/60", children: children })),
    h3: ({ children }) => (_jsx("h3", { className: "text-lg font-semibold text-text-primary mt-4 mb-2", children: children })),
    h4: ({ children }) => (_jsx("h4", { className: "text-base font-semibold text-text-primary mt-3 mb-1", children: children })),
    h5: ({ children }) => (_jsx("h5", { className: "text-sm font-semibold text-text-secondary mt-3 mb-1", children: children })),
    h6: ({ children }) => (_jsx("h6", { className: "text-xs font-semibold text-text-disabled uppercase tracking-wide mt-3 mb-1", children: children })),
    p: ({ children }) => (_jsx("p", { className: "text-sm text-text-primary leading-relaxed mb-3 last:mb-0", children: children })),
    blockquote: ({ children }) => (_jsx("blockquote", { className: "border-l-4 border-primary/50 pl-4 py-1 my-3 bg-primary-container/30 rounded-r-md text-text-secondary italic [&>p]:mb-0", children: children })),
    // ── Lists ──────────────────────────────────────────────────────────────
    ul: ({ children }) => (_jsx("ul", { className: "list-disc list-outside pl-5 mb-3 space-y-1 text-sm text-text-primary", children: children })),
    ol: ({ children }) => (_jsx("ol", { className: "list-decimal list-outside pl-5 mb-3 space-y-1 text-sm text-text-primary", children: children })),
    li: ({ children }) => (_jsx("li", { className: "leading-relaxed pl-1", children: children })),
    // ── Code ───────────────────────────────────────────────────────────────
    /** Fenced code blocks — uses mono font + surface-variant bg */
    pre: ({ children }) => (_jsx("pre", { className: "bg-surface-variant border border-border rounded-md p-4 my-3 overflow-x-auto text-sm font-mono text-text-primary whitespace-pre leading-relaxed", children: children })),
    /**
     * Inline code vs. fenced code block.
     * react-markdown passes the `node` prop; fenced code appears as <pre><code>.
     * When inside a <pre> the <pre> already handles styling, so we omit the
     * inline pill styles.
     */
    code: ({ children, className: langClassName }) => {
        // Fenced code (has a language class like "language-ts")
        if (langClassName) {
            return (_jsx("code", { className: `${langClassName} text-xs font-mono text-text-primary`, children: children }));
        }
        // Inline code
        return (_jsx("code", { className: "px-1.5 py-0.5 rounded-xs bg-surface-variant border border-border/60 text-xs font-mono text-primary", children: children }));
    },
    // ── Table (GFM) ────────────────────────────────────────────────────────
    table: ({ children }) => (_jsx("div", { className: "overflow-x-auto my-3 rounded-md border border-border overflow-hidden", children: _jsx("table", { className: "w-full text-sm border-collapse", children: children }) })),
    thead: ({ children }) => (_jsx("thead", { className: "bg-surface-variant", children: children })),
    tbody: ({ children }) => (_jsx("tbody", { children: children })),
    tr: ({ children }) => (_jsx("tr", { className: "border-t border-border hover:bg-surface-variant/50 transition-colors duration-fast", children: children })),
    th: ({ children }) => (_jsx("th", { className: "px-3 py-2 text-left font-semibold text-text-secondary border-r border-border last:border-r-0", children: children })),
    td: ({ children }) => (_jsx("td", { className: "px-3 py-2 text-text-primary border-r border-border/40 last:border-r-0", children: children })),
    // ── Inline elements ────────────────────────────────────────────────────
    a: ({ href, children }) => {
        return (_jsx("a", { href: href, target: "_blank", rel: "noopener noreferrer", className: LINK_CLASS, children: _jsx(InsideLink, { value: true, children: children }) }));
    },
    strong: ({ children }) => (_jsx("strong", { className: "font-semibold text-text-primary", children: children })),
    em: ({ children }) => (_jsx("em", { className: "italic text-text-secondary", children: children })),
    del: ({ children }) => (_jsx("del", { className: "line-through text-text-disabled", children: children })),
    // ── Images ─────────────────────────────────────────────────────────────
    img: ({ src, alt }) => (_jsx("img", { src: src, alt: alt ?? '', className: "max-w-full h-auto rounded-md my-3 border border-border/60", loading: "lazy" })),
    // ── Horizontal rule ────────────────────────────────────────────────────
    hr: () => _jsx("hr", { className: "border-t border-border my-4" }),
    // ── GFM task list checkbox ─────────────────────────────────────────────
    input: ({ type, checked, disabled }) => {
        if (type === 'checkbox') {
            return (_jsx("input", { type: "checkbox", checked: checked, disabled: disabled, readOnly: true, className: "mr-2 rounded-xs accent-primary cursor-default" }));
        }
        return null;
    },
};
/** An image shown as a link to it, so nothing is requested until someone follows it. */
function ImageAsLink({ src, alt }) {
    const insideLink = useContext(InsideLink);
    const url = typeof src === 'string' ? src : '';
    const label = alt || url;
    // A badge such as [![build](…/b.svg)](…/run) is already a link: its label is enough.
    if (!url || insideLink)
        return _jsx("span", { children: label });
    return (_jsx("a", { href: url, target: "_blank", rel: "noopener noreferrer", title: url, className: LINK_CLASS, children: label }));
}
/**
 * Element-level renderers for prose variant — larger text and comfortable
 * line-height for long-form document reading.
 */
const proseComponents = {
    ...components,
    p: ({ children }) => (_jsx("p", { className: "text-base text-text-secondary leading-[1.7] mb-4 last:mb-0", children: children })),
    // Inline code in prose: text-sm so it doesn't feel tiny next to text-base body.
    code: ({ children, className: langClassName }) => {
        if (langClassName) {
            return (_jsx("code", { className: `${langClassName} text-xs font-mono text-text-primary`, children: children }));
        }
        return (_jsx("code", { className: "px-1.5 py-0.5 rounded-xs bg-surface-variant border border-border/60 text-sm font-mono text-primary", children: children }));
    },
    ul: ({ children }) => (_jsx("ul", { className: "list-disc list-outside pl-5 mb-4 space-y-1.5 text-base text-text-primary", children: children })),
    ol: ({ children }) => (_jsx("ol", { className: "list-decimal list-outside pl-5 mb-4 space-y-1.5 text-base text-text-primary", children: children })),
    li: ({ children }) => (_jsx("li", { className: "leading-[1.7] pl-1", children: children })),
};
export function MarkdownViewer({ content, className = '', variant = 'default', allowImages = true }) {
    const variantComponents = variant === 'prose' ? proseComponents : components;
    const resolvedComponents = allowImages ? variantComponents : { ...variantComponents, img: ImageAsLink };
    return (_jsx("div", { className: `markdown-viewer ${className}`, children: _jsx(ReactMarkdown, { remarkPlugins: [remarkGfm], components: resolvedComponents, children: content }) }));
}
