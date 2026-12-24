/**
 * A remark plugin for what people and agents write in an issue: every line stays a line, as they
 * saw it while writing. Markdown would join the lines of a paragraph, and those of HTML, which here
 * is text as any other.
 */

import type { MarkdownNode } from '@/utils/plainText';

/** What holds blocks: a piece of HTML in one of them stands on its own, as a paragraph. */
const HOLDS_BLOCKS = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition']);

const linesOf = (text: string): MarkdownNode[] =>
  text.split(/\r?\n/).flatMap((value, i) => (i > 0 ? [{ type: 'break' }, { type: 'text', value }] : [{ type: 'text', value }]));

function split(node: MarkdownNode): void {
  node.children = node.children?.flatMap((child) => {
    if (child.type !== 'text' && child.type !== 'html') {
      split(child);
      return child;
    }
    const lines = linesOf(child.value ?? '');
    return HOLDS_BLOCKS.has(node.type) ? { type: 'paragraph', children: lines } : lines;
  });
}

export const keepLines = () => split;
