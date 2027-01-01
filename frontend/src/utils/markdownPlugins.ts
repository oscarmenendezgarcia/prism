/** What MarkdownViewer changes in a text once remark has read it, and before it is drawn. */

import type { MarkdownNode } from '@/utils/plainText';

/** What holds blocks: a piece of HTML in one of them stands on its own, as a paragraph. */
const HOLDS_BLOCKS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);

const linesOf = (text: string): MarkdownNode[] =>
  text.split(/\r?\n/).flatMap((value, i) => (i > 0 ? [{ type: 'break' }, { type: 'text', value }] : [{ type: 'text', value }]));

function splitLines(node: MarkdownNode): void {
  node.children = node.children?.flatMap((child) => {
    if (child.type !== 'text' && child.type !== 'html') {
      splitLines(child);
      return child;
    }
    const lines = linesOf(child.value ?? '');
    return HOLDS_BLOCKS.has(node.type) ? { type: 'paragraph', children: lines } : lines;
  });
}

/**
 * Every line stays a line, as whoever wrote it saw it. Markdown would join the lines of a
 * paragraph, and those of HTML, which here is text as any other.
 */
export const keepLines = () => splitLines;

function dropAlign(node: MarkdownNode): void {
  if (node.type === 'table') node.align = null;
  node.children?.forEach(dropAlign);
}

/**
 * A row has only the cells that were written. With its alignment, which is not shown, a table fills
 * each row up to the columns of its header: a few thousand characters made 640,000 cells.
 */
export const onlyWrittenCells = () => dropAlign;

interface DrawnNode { type: string; tagName?: string; value?: string; properties?: object; position?: { start: { line: number }; end: { line: number } }; children?: DrawnNode[] }

/** Code between fences begins one line after them: it takes more lines than its text has. */
function firstLineOf({ position, children }: DrawnNode): number | undefined {
  if (!position) return undefined;
  const [start, end] = [position.start.line, position.end.line];
  const lines = (children?.[0]?.children?.[0]?.value ?? '').trimEnd().split('\n').length;
  return end - start + 1 > lines ? start + 1 : start;
}

function wrapLines(node: DrawnNode, line?: number): void {
  node.children = node.children?.map((child) => {
    const at = node.tagName === 'pre' ? line : child.position?.start.line ?? line;
    wrapLines(child, child.tagName === 'pre' ? firstLineOf(child) : at);
    // The title of the footnotes is in no line.
    if (at === undefined || (child.type !== 'text' && child.type !== 'raw') || !child.value?.trim()) return child;
    return { type: 'element', tagName: 'span', properties: { dataLine: at }, children: [child] };
  });
}

/** Each piece of text says on what line of the file it begins: for the notes on it. */
export const tellLines = () => (tree: DrawnNode) => wrapLines(tree);
