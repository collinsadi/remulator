// A model's answer, drawn as text: paragraphs, lists, inline code and blocks of code, and nothing
// else. No HTML is read from it, no picture is drawn and no address is made a link, so an answer
// can carry nothing out of the page.

import type { ReactNode } from 'react';

export type Block =
  { kind: 'paragraph'; text: string } | { kind: 'list'; ordered: boolean; items: string[] } | { kind: 'code'; text: string };

/** The blocks of an answer: a block of code runs between its fences, a list is lines that begin with "- " or "1. ". */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  const close = (): void => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trimStart().startsWith('```')) {
      close();
      const code: string[] = [];
      for (i += 1; i < lines.length && !lines[i]!.trimStart().startsWith('```'); i += 1) code.push(lines[i]!);
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      close();
      const ordered = item[2] !== undefined;
      const last = blocks.at(-1);
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item[3]!);
      else blocks.push({ kind: 'list', ordered, items: [item[3]!] });
      continue;
    }
    if (line.trim() === '') close();
    else paragraph.push(line.trim());
  }
  close();
  return blocks;
}

/** A line of text with its inline code set apart. Emphasis marks are left out, not drawn. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`)/).map((part, index) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <code key={index} className="rounded bg-track px-1 font-mono text-[0.92em]">
        {part.slice(1, -1)}
      </code>
    ) : (
      part.replace(/\*\*|__/g, '')
    )
  );
}

export function Words({ text }: { text: string }) {
  return (
    <div className="grid gap-2 text-body text-fg-soft">
      {blocksOf(text).map((block, index) => {
        if (block.kind === 'code')
          return (
            <pre key={index} className="overflow-x-auto rounded-xl bg-night p-3 text-label text-fg">
              <code className="font-mono">{block.text}</code>
            </pre>
          );
        if (block.kind === 'list') {
          const items = block.items.map((item, k) => <li key={k}>{inline(item)}</li>);
          return block.ordered ? (
            <ol key={index} className="list-decimal pl-5">
              {items}
            </ol>
          ) : (
            <ul key={index} className="list-disc pl-5">
              {items}
            </ul>
          );
        }
        return <p key={index}>{inline(block.text)}</p>;
      })}
    </div>
  );
}
