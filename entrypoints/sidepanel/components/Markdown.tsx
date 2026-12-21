import { Fragment, type ReactNode } from 'react';
import { Box, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';

// A small Markdown renderer for the bundled guide. It covers what guide.md uses:
// headings, paragraphs, flat lists, fenced code, tables, and inline code, bold and links.

export type MarkdownBlock =
  | { kind: 'heading'; level: number; text: string; id: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'code'; text: string }
  | { kind: 'table'; header: string[]; rows: string[][] };

const HEADING = /^(#{1,4})\s+(.*)$/;
const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+\.\s+(.*)$/;
const FENCE = /^\s*```/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}/;

export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  const startsBlock = (line: string) =>
    HEADING.test(line) || BULLET.test(line) || NUMBERED.test(line) || FENCE.test(line) || TABLE_ROW.test(line);

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }

    if (FENCE.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i]!)) code.push(lines[i++]!);
      i++; // closing fence
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const text = heading[2]!.trim();
      blocks.push({ kind: 'heading', level: heading[1]!.length, text, id: headingId(text) });
      i++;
      continue;
    }

    if (TABLE_ROW.test(line) && TABLE_DIVIDER.test(lines[i + 1] ?? '')) {
      const header = tableCells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i]!)) rows.push(tableCells(lines[i++]!));
      blocks.push({ kind: 'table', header, rows });
      continue;
    }

    if (BULLET.test(line) || NUMBERED.test(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBERED;
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i]!;
        const item = current.match(marker);
        if (item) {
          items.push(item[1]!.trim());
        } else if (current.trim() && /^\s+/.test(current) && !startsBlock(current)) {
          // An indented line continues the item above it.
          items[items.length - 1] += ' ' + current.trim();
        } else {
          break;
        }
        i++;
      }
      blocks.push({ kind: 'list', ordered: marker === NUMBERED, items });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !startsBlock(lines[i]!)) paragraph.push(lines[i++]!.trim());
    blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }
  return blocks;
}

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g;

const codeSx = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: '0.92em',
  px: 0.5,
  py: 0.1,
  borderRadius: 0.5,
  bgcolor: 'action.hover',
  overflowWrap: 'anywhere',
} as const;

function renderInline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <Box key={i} component="code" sx={codeSx}>
          {part.slice(1, -1)}
        </Box>
      );
    }
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{renderInline(part.slice(2, -2))}</strong>;
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      // Only web links are clickable; anything else is shown as plain text.
      if (!/^https?:\/\//i.test(link[2]!)) return <Fragment key={i}>{link[1]}</Fragment>;
      return (
        <Link key={i} href={link[2]} target="_blank" rel="noreferrer">
          {link[1]}
        </Link>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const bodySx = { fontSize: '0.78rem', lineHeight: 1.6 } as const;

function renderBlock(block: MarkdownBlock, key: number): ReactNode {
  switch (block.kind) {
    case 'heading': {
      const top = block.level === 1;
      return (
        <Typography
          key={key}
          id={block.id}
          component={top ? 'h1' : block.level === 2 ? 'h2' : 'h3'}
          sx={{
            fontSize: top ? '1.05rem' : block.level === 2 ? '0.9rem' : '0.8rem',
            fontWeight: 700,
            lineHeight: 1.3,
            mt: top ? 0 : block.level === 2 ? 2.5 : 1.5,
            mb: 0.75,
            color: block.level === 2 ? 'primary.light' : 'text.primary',
            scrollMarginTop: 8,
          }}
        >
          {renderInline(block.text)}
        </Typography>
      );
    }
    case 'paragraph':
      return (
        <Typography key={key} sx={{ ...bodySx, mb: 1 }}>
          {renderInline(block.text)}
        </Typography>
      );
    case 'list':
      return (
        <Box key={key} component={block.ordered ? 'ol' : 'ul'} sx={{ ...bodySx, pl: 2.5, mt: 0, mb: 1 }}>
          {block.items.map((item, i) => (
            <Box key={i} component="li" sx={{ mb: 0.4 }}>
              {renderInline(item)}
            </Box>
          ))}
        </Box>
      );
    case 'code':
      return (
        <Box
          key={key}
          component="pre"
          sx={{
            fontFamily: codeSx.fontFamily,
            fontSize: '0.7rem',
            lineHeight: 1.5,
            m: 0,
            mb: 1,
            p: 1,
            borderRadius: 1,
            border: 1,
            borderColor: 'divider',
            bgcolor: '#0F141A',
            overflowX: 'auto',
          }}
        >
          <code>{block.text}</code>
        </Box>
      );
    case 'table':
      return (
        <Box key={key} sx={{ overflowX: 'auto', mb: 1, border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {block.header.map((cell, i) => (
                  <TableCell key={i} sx={{ fontSize: '0.7rem', fontWeight: 700, py: 0.6, px: 1 }}>
                    {renderInline(cell)}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {block.rows.map((row, r) => (
                <TableRow key={r}>
                  {row.map((cell, c) => (
                    <TableCell
                      key={c}
                      sx={{
                        fontSize: '0.72rem',
                        lineHeight: 1.5,
                        py: 0.6,
                        px: 1,
                        verticalAlign: 'top',
                        // Keep the short first column (action or shortcut) on one line.
                        ...(c === 0 && { whiteSpace: 'nowrap', '& code': { overflowWrap: 'normal' } }),
                      }}
                    >
                      {renderInline(cell)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      );
  }
}

export default function Markdown({ blocks }: { blocks: MarkdownBlock[] }) {
  return <Box>{blocks.map((block, i) => renderBlock(block, i))}</Box>;
}
