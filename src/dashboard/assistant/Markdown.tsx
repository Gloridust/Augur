// The little Markdown a small model writes: paragraphs, lists, headings,
// bold, inline and fenced code, http links. Built as elements, never as
// HTML, so model output can't inject markup.
import type { ReactNode } from 'react';
import { Box } from '@mui/material';

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('`') && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (link) {
      return (
        <a key={i} href={link[2]} target="_blank" rel="noreferrer">
          {link[1]}
        </a>
      );
    }
    return part;
  });
}

type Block =
  | { kind: 'code'; text: string }
  | { kind: 'ul' | 'ol'; items: string[]; start?: number }
  | { kind: 'h'; text: string }
  | { kind: 'p'; text: string };

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      const body: string[] = [];
      // An unfinished fence is simply still streaming.
      while (++i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i]);
      blocks.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    if (!line.trim()) {
      blocks.push({ kind: 'p', text: '' });
      continue;
    }
    const last = blocks[blocks.length - 1];
    const bullet = /^\s*[-*•]\s+(.*)/.exec(line);
    const number = /^\s*(\d+)[.)、]\s*(.*)/.exec(line);
    const heading = /^#{1,6}\s+(.*)/.exec(line);
    if (bullet) {
      if (last?.kind === 'ul') last.items.push(bullet[1]);
      else blocks.push({ kind: 'ul', items: [bullet[1]] });
    } else if (number) {
      if (last?.kind === 'ol') last.items.push(number[2]);
      else blocks.push({ kind: 'ol', items: [number[2]], start: Number(number[1]) });
    } else if (heading) {
      blocks.push({ kind: 'h', text: heading[1] });
    } else if (last?.kind === 'p' && last.text) {
      last.text += `\n${line}`;
    } else {
      blocks.push({ kind: 'p', text: line });
    }
  }
  return blocks.filter((b) => b.kind !== 'p' || b.text);
}

export function Markdown({ text }: { text: string }) {
  return (
    <Box
      sx={{
        overflowWrap: 'anywhere',
        '& p': { m: 0, whiteSpace: 'pre-wrap' },
        '& ul, & ol': { my: 0, pl: 2.5 },
        '& li + li': { mt: 0.4 },
        '& a': { color: 'primary.main', textUnderlineOffset: '2px' },
        '& code': { fontSize: '0.88em', px: 0.5, py: 0.1, borderRadius: 0.5, bgcolor: 'action.hover' },
        '& pre': { m: 0, p: 1.25, borderRadius: 1, overflowX: 'auto', bgcolor: 'action.hover', fontSize: 12.5 },
        '& pre code': { p: 0, bgcolor: 'transparent' },
        '&& > * + *': { mt: 1.25 },
      }}
    >
      {parseBlocks(text).map((b, i) => {
        if (b.kind === 'code') {
          return (
            <pre key={i}>
              <code>{b.text}</code>
            </pre>
          );
        }
        if (b.kind === 'h') {
          return (
            <Box key={i} component="p" sx={{ fontWeight: 600 }}>
              {inline(b.text)}
            </Box>
          );
        }
        if (b.kind === 'p') return <p key={i}>{inline(b.text)}</p>;
        const items = b.items.map((x, j) => <li key={j}>{inline(x)}</li>);
        return b.kind === 'ul' ? (
          <ul key={i}>{items}</ul>
        ) : (
          <ol key={i} start={b.start}>
            {items}
          </ol>
        );
      })}
    </Box>
  );
}
