import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MarkdownViewer } from '../../src/components/shared/MarkdownViewer';
import { MARKDOWN_COMMENT, SYMBOLS } from '../helpers/markdownComment';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderMd(content: string, className?: string) {
  return render(<MarkdownViewer content={content} className={className} />);
}

// ---------------------------------------------------------------------------
// Wrapper
// ---------------------------------------------------------------------------

describe('MarkdownViewer — wrapper', () => {
  it('renders a wrapper div with markdown-viewer class', () => {
    const { container } = renderMd('Hello');
    expect(container.firstChild).toHaveClass('markdown-viewer');
  });

  it('forwards extra className to the wrapper', () => {
    const { container } = renderMd('x', 'extra-class');
    expect(container.firstChild).toHaveClass('extra-class');
  });

  it('renders empty content without crashing', () => {
    const { container } = renderMd('');
    expect(container.firstChild).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Headings
// ---------------------------------------------------------------------------

describe('MarkdownViewer — headings', () => {
  it('renders h1', () => {
    renderMd('# Title');
    expect(screen.getByRole('heading', { level: 1, name: 'Title' })).toBeInTheDocument();
  });

  it('renders h2', () => {
    renderMd('## Section');
    expect(screen.getByRole('heading', { level: 2, name: 'Section' })).toBeInTheDocument();
  });

  it('renders h3', () => {
    renderMd('### Sub');
    expect(screen.getByRole('heading', { level: 3, name: 'Sub' })).toBeInTheDocument();
  });

  it('renders h4', () => {
    renderMd('#### H4');
    expect(screen.getByRole('heading', { level: 4, name: 'H4' })).toBeInTheDocument();
  });

  it('renders h5', () => {
    renderMd('##### H5');
    expect(screen.getByRole('heading', { level: 5, name: 'H5' })).toBeInTheDocument();
  });

  it('renders h6', () => {
    renderMd('###### H6');
    expect(screen.getByRole('heading', { level: 6, name: 'H6' })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Paragraphs and inline elements
// ---------------------------------------------------------------------------

describe('MarkdownViewer — paragraphs and inline elements', () => {
  it('renders a plain paragraph', () => {
    renderMd('Hello world');
    expect(screen.getByText('Hello world')).toBeInTheDocument();
  });

  it('renders bold text', () => {
    renderMd('**bold**');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });

  it('renders italic text', () => {
    renderMd('*italic*');
    expect(screen.getByText('italic').tagName).toBe('EM');
  });

  it('renders strikethrough (GFM)', () => {
    renderMd('~~strike~~');
    expect(screen.getByText('strike').tagName).toBe('DEL');
  });

  it('renders inline code', () => {
    renderMd('use `foo()` here');
    expect(screen.getByText('foo()')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

describe('MarkdownViewer — links', () => {
  it('renders a link with correct href', () => {
    renderMd('[Click](https://example.com)');
    const link = screen.getByRole('link', { name: 'Click' });
    expect(link).toHaveAttribute('href', 'https://example.com');
  });

  it('opens links in a new tab', () => {
    renderMd('[link](https://example.com)');
    const link = screen.getByRole('link', { name: 'link' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

describe('MarkdownViewer — images', () => {
  it('renders images by default', () => {
    const { container } = renderMd('![chart](https://example.com/c.png)');
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.com/c.png');
  });

  it('with allowImages={false}, an image is a link to it and nothing is fetched', () => {
    const { container } = render(<MarkdownViewer content="![chart](https://example.com/c.png)" allowImages={false} />);
    expect(container.querySelector('img')).toBeNull();
    const link = screen.getByRole('link', { name: 'chart' });
    expect(link).toHaveAttribute('href', 'https://example.com/c.png');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('with allowImages={false}, an image inside a link is its label, not a second link', () => {
    const { container } = render(<MarkdownViewer content="[![build](https://ci.example/b.svg)](https://ci.example/run)" allowImages={false} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a a')).toBeNull();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://ci.example/run');
    expect(links[0]).toHaveTextContent('build');
  });

  it('with allowImages={false}, an image without alt text shows its URL', () => {
    render(<MarkdownViewer content="![](https://example.com/c.png)" allowImages={false} />);
    expect(screen.getByRole('link', { name: 'https://example.com/c.png' })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

describe('MarkdownViewer — lists', () => {
  it('renders an unordered list', () => {
    renderMd('- Item A\n- Item B');
    expect(screen.getByText('Item A')).toBeInTheDocument();
    expect(screen.getByText('Item B')).toBeInTheDocument();
  });

  it('renders an ordered list', () => {
    renderMd('1. First\n2. Second');
    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
  });

  it('renders GFM task list checkboxes', () => {
    renderMd('- [x] Done\n- [ ] Todo');
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).not.toBeChecked();
  });
});

// ---------------------------------------------------------------------------
// Code blocks
// ---------------------------------------------------------------------------

describe('MarkdownViewer — code blocks', () => {
  it('renders a fenced code block inside a pre element', () => {
    const { container } = renderMd('```\nconsole.log("hi")\n```');
    const pre = container.querySelector('pre');
    expect(pre).toBeInTheDocument();
    expect(pre?.textContent).toContain('console.log');
  });

  it('renders a fenced code block with language class', () => {
    const { container } = renderMd('```typescript\nconst x = 1;\n```');
    const code = container.querySelector('code.language-typescript');
    expect(code).toBeInTheDocument();
  });

  it.each(['default', 'prose'] as const)('a fenced block without a language has one box, not one per line (%s)', (variant) => {
    render(<MarkdownViewer content={'run `npm test`\n\n```\nnpm ci\n```'} variant={variant} />);
    expect(screen.getByText('npm test')).toHaveClass('bg-surface-variant');
    expect(screen.getByText('npm ci')).not.toHaveClass('bg-surface-variant');
  });
});

// ---------------------------------------------------------------------------
// What cannot be read
// ---------------------------------------------------------------------------

describe('MarkdownViewer — what cannot be read', () => {
  it('shows what overflows the parser as it was written, and the next text as usual', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stars = `${'*'.repeat(6000)}a${'*'.repeat(6000)}`;
    const { container, rerender } = render(<MarkdownViewer content={stars} />);
    expect(container.textContent).toBe(stars);
    expect(logged).toHaveBeenCalled();
    rerender(<MarkdownViewer content="**fine**" />);
    expect(screen.getByText('fine').tagName).toBe('STRONG');
    logged.mockRestore();
  });

  it.each([['quotes', '>'], ['lists', '- '], ['steps', '1. '], ['both', '> - ']])('does not try to read thousands of nested %s', (_, mark) => {
    const text = `${mark.repeat(2500 / mark.length)}a`;
    const { container } = render(<MarkdownViewer content={text} />);
    expect(container.textContent).toBe(text);
  });

  it.each(['> > > tres', '- - uno', `${'-'.repeat(80)}`, `| a |\n|${'-'.repeat(80)}|`])('reads %j, which is not that', (text) => {
    expect(render(<MarkdownViewer content={text} />).container.querySelector('blockquote, ul, hr, table')).not.toBeNull();
  });

  it('a table draws only the cells that were written', () => {
    const { container } = render(<MarkdownViewer content={`${'|a'.repeat(100)}\n${'|-'.repeat(100)}\n${'|b\n'.repeat(100)}`} />);
    expect(container.querySelectorAll('td')).toHaveLength(100);
  });
});

// ---------------------------------------------------------------------------
// Blockquote
// ---------------------------------------------------------------------------

describe('MarkdownViewer — blockquote', () => {
  it('renders a blockquote', () => {
    const { container } = renderMd('> quoted text');
    const bq = container.querySelector('blockquote');
    expect(bq).toBeInTheDocument();
    expect(bq?.textContent).toContain('quoted text');
  });
});

// ---------------------------------------------------------------------------
// Horizontal rule
// ---------------------------------------------------------------------------

describe('MarkdownViewer — horizontal rule', () => {
  it('renders a horizontal rule', () => {
    const { container } = renderMd('---');
    expect(container.querySelector('hr')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// GFM Tables
// ---------------------------------------------------------------------------

describe('MarkdownViewer — GFM tables', () => {
  const TABLE_MD = `
| Name | Age |
|------|-----|
| Alice | 30 |
| Bob   | 25 |
`.trim();

  it('renders a table element', () => {
    const { container } = renderMd(TABLE_MD);
    expect(container.querySelector('table')).toBeInTheDocument();
  });

  it('renders thead and tbody', () => {
    const { container } = renderMd(TABLE_MD);
    expect(container.querySelector('thead')).toBeInTheDocument();
    expect(container.querySelector('tbody')).toBeInTheDocument();
  });

  it('renders header cells', () => {
    renderMd(TABLE_MD);
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Age')).toBeInTheDocument();
  });

  it('renders data cells', () => {
    renderMd(TABLE_MD);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Complex document
// ---------------------------------------------------------------------------

describe('MarkdownViewer — complex document', () => {
  const COMPLEX = `
# ADR-1: Authentication

## Status
Accepted

## Context
We need **secure** authentication.

- Option A: JWT
- Option B: sessions

\`\`\`typescript
const token = sign(payload, secret);
\`\`\`

> Prefer stateless tokens for scalability.

---

| Criterion | JWT | Session |
|-----------|-----|---------|
| Stateless | Yes | No      |
`.trim();

  it('renders all major elements without crashing', () => {
    renderMd(COMPLEX);
    expect(screen.getByRole('heading', { level: 1, name: 'ADR-1: Authentication' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Status' })).toBeInTheDocument();
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(screen.getByText('secure')).toBeInTheDocument();
    expect(screen.getByText('Option A: JWT')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// A comment
// ---------------------------------------------------------------------------

describe('MarkdownViewer — a comment', () => {
  const comment = (content: string) => render(<MarkdownViewer content={content} variant="comment" />).container;
  /** Its text, with a line for each <br>. */
  const lines = (element: Element) => element.innerHTML.split('<br>').map((line) => line.replace(/<[^>]+>/g, '').trim());

  it('shows the bold, the code and the table of the comment of PB-61, and none of their symbols', () => {
    const container = comment(MARKDOWN_COMMENT);
    expect(container.textContent).not.toMatch(SYMBOLS);
    expect(screen.getByText('De la persona').tagName).toBe('STRONG');
    expect(screen.getByText('v2').tagName).toBe('CODE');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Opción', 'Hoy', 'Recomendación', 'Razón']);
    expect(screen.getAllByRole('row')).toHaveLength(6);
  });

  it('a table and a block of code have a box that scrolls and takes the focus of the keyboard', () => {
    comment(`${MARKDOWN_COMMENT}\n\n\`\`\`\nnpm ci\n\`\`\``);
    for (const [name, holds] of [['Table', screen.getByRole('table')], ['Code', screen.getByText('npm ci')]] as const) {
      const box = screen.getByRole('group', { name });
      expect(box).toContainElement(holds);
      expect(box).toHaveClass('overflow-x-auto');
      expect(box).toHaveAttribute('tabindex', '0');
    }
    expect(screen.getAllByRole('cell')[0]).toHaveClass('min-w-32');
  });

  it('a footnote is text, not a link that opens the app again', () => {
    const container = comment('Dicho[^1]\n\n[^1]: la nota');
    expect(container).toHaveTextContent('la nota');
    expect(container.querySelector('a')).toBeNull();
  });

  it.each([
    ['of a text', 'Hola\nqué tal\r\nadiós', 'p', ['Hola', 'qué tal', 'adiós']],
    ['of a step of a list', '- uno\n  y medio\n- dos', 'li', ['uno', 'y medio']],
    ['within bold', '**a\nb**', 'strong', ['a', 'b']],
    ['of HTML, which is text', '<div>\n  <b>x</b>\n</div>', 'p', ['&lt;div&gt;', '&lt;b&gt;x&lt;/b&gt;', '&lt;/div&gt;']],
  ])('keeps the lines %s', (_, content, selector, expected) => {
    expect(lines(comment(content).querySelector(selector)!)).toEqual(expected);
  });

  it('keeps the lines of code as they are', () => {
    expect(comment('```\na\n  b\n```').querySelector('pre')!.textContent).toBe('a\n  b\n');
  });

  it('a heading weighs less than the title of the issue, and goes under its sections', () => {
    comment('# Uno\n\n## Dos\n\n### Tres');
    expect(screen.getByRole('heading', { name: 'Uno', level: 4 })).toHaveClass('text-base');
    expect(screen.getByRole('heading', { name: 'Dos', level: 5 })).toHaveClass('text-sm');
    expect(screen.getByRole('heading', { name: 'Tres', level: 6 })).toBeInTheDocument();
  });

  it('a list goes on from the number it was given', () => {
    expect(comment('3. tres\n4. cuatro').querySelector('ol')).toHaveAttribute('start', '3');
  });

  it('runs and fetches nothing of what others write', () => {
    const container = comment([
      '<script>window.hacked = true</script>', '<img src=x onerror="window.hacked = true">', '<iframe src="https://evil.example"></iframe>',
      '![pixel](https://evil.example/p.png)', '[run](javascript:alert(1))', '[data](data:text/html,<script>alert(1)</script>)', '[ok](https://prism.example)',
    ].join('\n\n'));
    expect(container.querySelector('script, img, iframe, style, [onerror], [style]')).toBeNull();
    expect(container).toHaveTextContent('<script>window.hacked = true</script>');
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://evil.example/p.png', '', '', 'https://prism.example']);
    container.querySelectorAll('a').forEach((a) => expect(a).toHaveAttribute('rel', 'noopener noreferrer'));
  });
});

describe('the lines of the file, for the notes on it', () => {
  const lineOf = (text: string) => [...document.querySelectorAll('[data-line]')].filter((el) => el.textContent!.includes(text)).pop()?.getAttribute('data-line');
  const FILE = ['---', 'a: 1', '---', '# Title', '', 'Some **strong** words', '', '```js', 'let code;', '```', '', '| a | b |', '|---|---|', '| c | cell |', '', '<div>html</div>', '', '- one', '- two'];

  it.each([['\n', 'LF'], ['\r\n', 'CRLF']])('are told of each piece of text, also of HTML (%j, %s)', (end) => {
    render(<MarkdownViewer content={FILE.join(end)} variant="prose" withLines />);
    for (const text of ['Title', 'strong', 'let code', 'cell', 'html', 'two']) expect([text, lineOf(text)]).toEqual([text, String(FILE.findIndex((line) => line.includes(text)) + 1)]);
  });

  it('are in no other text', () => {
    render(<MarkdownViewer content={FILE.join('\n')} variant="prose" />);
    expect(document.querySelector('[data-line]')).toBeNull();
  });
});
