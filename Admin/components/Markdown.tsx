"use client";

import React from "react";

// ─── Token types ──────────────────────────────────────────────────────────────
type Token =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: "hr" }
  | { type: "blockquote"; lines: string[] }
  | { type: "codeblock"; lang: string; code: string; closed: boolean }
  | { type: "ul"; items: string[] }
  | { type: "ol"; start: number; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "paragraph"; lines: string[] };

const isTableSeparator = (line: string) =>
  /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "`") inCode = !inCode;
    if (ch === "|" && !inCode && trimmed[i - 1] !== "\\") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function renderCellContent(text: string, prefix: string): React.ReactNode {
  const parts = text.split(/<br\s*\/?>/i);
  if (parts.length === 1) return parseInline(text, prefix);
  return parts.map((part, idx) => (
    <React.Fragment key={`${prefix}-br-${idx}`}>
      {idx > 0 && <br />}
      {parseInline(part.trim(), `${prefix}-p-${idx}`)}
    </React.Fragment>
  ));
}

function TableBlock({ headers, rows, baseKey }: { headers: string[]; rows: string[][]; baseKey: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    const cleanCell = (s: string) => s.replace(/<br\s*\/?>/gi, " ").replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").trim();
    const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = `<table><thead><tr>${headers.map((h) => `<th>${escHtml(cleanCell(h))}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${headers.map((_, c) => `<td>${escHtml(cleanCell(r[c] ?? ""))}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
    const tsv = [
      headers.map(cleanCell).join("\t"),
      ...rows.map((r) => headers.map((_, c) => cleanCell(r[c] ?? "")).join("\t")),
    ].join("\n");

    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([tsv], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(tsv);
      }
    } catch {
      await navigator.clipboard.writeText(tsv);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div data-table-wrap className="rounded-lg border border-line overflow-hidden bg-paper-2">
      <div data-table-bar className="flex items-center justify-between px-3 py-1.5 bg-paper border-b border-line text-[11px] font-mono text-stone">
        <span>table</span>
        <button
          type="button"
          data-table-copy
          onClick={handleCopy}
          className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-sans transition-all cursor-pointer ${
            copied
              ? "bg-green-500/20 text-green-400 border border-green-600/40"
              : "bg-paper-2 text-stone hover:text-brand border border-line"
          }`}
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs md:text-sm border-collapse text-left">
          <thead className="bg-paper border-b border-line">
            <tr>
              {headers.map((h, j) => (
                <th key={`${baseKey}-th-${j}`} className="px-3 py-2 font-label text-[11px] uppercase tracking-[0.1em] text-stone font-medium whitespace-nowrap">
                  {renderCellContent(h, `${baseKey}-h-${j}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, r) => (
              <tr key={`${baseKey}-tr-${r}`} className="align-top">
                {headers.map((_, c) => (
                  <td key={`${baseKey}-td-${r}-${c}`} className="px-3 py-2 text-char leading-relaxed">
                    {renderCellContent(row[c] ?? "", `${baseKey}-c-${r}-${c}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Parse inline markdown (bold, italic, code, links) ────────────────────────
// ADDED `prefix` parameter to guarantee unique keys across flatMap merges
function parseInline(text: string, prefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    
    // Combine our unique block/line prefix with the regex index
    const k = `${prefix}-${match.index}-${keyCounter++}`;
    
    if (match[2] !== undefined) {
      parts.push(<strong key={k} className="font-semibold text-char">{parseInline(match[2], `${k}-b`)}</strong>);
    } else if (match[3] !== undefined) {
      parts.push(<em key={k} className="italic text-char/90">{match[3]}</em>);
    } else if (match[4] !== undefined) {
      parts.push(
        <code key={k} className="px-1.5 py-0.5 rounded bg-paper border border-line text-brand text-[11px] font-mono">
          {match[4]}
        </code>
      );
    } else if (match[5] !== undefined) {
      parts.push(
        // FIXED: Restored the <a tag opener
        <a
          key={k}
          href={match[6]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand hover:underline underline underline-offset-2 transition-colors"
        >
          {match[5]}
        </a>
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

// ─── Code block with copy button ──────────────────────────────────────────────
function CodeBlock({
  lang,
  code,
  isStreaming,
  closed,
}: {
  lang: string;
  code: string;
  isStreaming: boolean;
  closed: boolean;
}) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="rounded-lg overflow-hidden border border-line">
      {/* Header bar */}
      <div className="px-4 py-1.5 bg-paper-2 border-b border-line flex items-center justify-between">
        <span className="text-[11px] text-brand font-mono">
          {lang || "code"}
        </span>
        <div className="flex items-center gap-2">
          {isStreaming && !closed && (
            <span className="text-stone text-[10px]">streaming…</span>
          )}
          <button
            onClick={handleCopy}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium transition-all duration-150
              ${
                copied
                  ? "bg-green-500/20 text-green-400 border border-green-600/40"
                  : "bg-paper-2 text-stone hover:text-brand border border-line"
              }`}
          >
            {copied ? (
              <>
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Copied!
              </>
            ) : (
              <>
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <rect x="4" y="1" width="7" height="8" rx="1" stroke="currentColor" strokeWidth="1.3" />
                  <rect x="1" y="3" width="7" height="8" rx="1" stroke="currentColor" strokeWidth="1.3" fill="none" />
                </svg>
                Copy
              </>
            )}
          </button>
        </div>
      </div>
      {/* Code area */}
      <pre className="bg-paper p-4 overflow-x-auto text-xs leading-relaxed">
        <code className="text-char font-mono whitespace-pre">{code}</code>
      </pre>
    </div>
  );
}

// ─── Block-level tokenizer ────────────────────────────────────────────────────
function tokenize(markdown: string): Token[] {
  // Guard against undefined streams
  const safeMarkdown = markdown || "";
  const lines = safeMarkdown.split("\n");
  const tokens: Token[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // ── Fenced code block (including indented inside lists) ──────────────────
    const fenceOpen = line.match(/^\s*```(.*)$/);
    if (fenceOpen) {
      const lang = fenceOpen[1].trim();
      const codeLines: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (/^\s*```\s*$/.test(lines[i])) {
          closed = true;
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      tokens.push({ type: "codeblock", lang, code: codeLines.join("\n"), closed });
      continue;
    }

    // ── Heading ──────────────────────────────────────────────────────────────
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      tokens.push({
        type: "heading",
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    // ── Horizontal rule ──────────────────────────────────────────────────────
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      tokens.push({ type: "hr" });
      i++;
      continue;
    }

    // ── Blockquote ───────────────────────────────────────────────────────────
    if (/^>\s?/.test(line)) {
      const bqLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        bqLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      tokens.push({ type: "blockquote", lines: bqLines });
      continue;
    }

    // ── Unordered list ───────────────────────────────────────────────────────
    if (/^[-*+]\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*+]\s/, ""));
        i++;
      }
      tokens.push({ type: "ul", items });
      continue;
    }

    // ── Ordered list ─────────────────────────────────────────────────────────
    const olStart = line.match(/^(\d+)\.\s/);
    if (olStart) {
      const start = parseInt(olStart[1], 10);
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s/, ""));
        i++;
      }
      tokens.push({ type: "ol", start, items });
      continue;
    }

    // ── Markdown table ───────────────────────────────────────────────────────
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      tokens.push({ type: "table", headers, rows });
      continue;
    }

    // ── Blank line ───────────────────────────────────────────────────────────
    if (line.trim() === "") {
      i++;
      continue;
    }

    // ── Paragraph ────────────────────────────────────────────────────────────
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) &&
      !/^#{1,6}\s/.test(lines[i]) &&
      !/^\s*```/.test(lines[i]) &&
      !/^[-*+]\s/.test(lines[i]) &&
      !/^\d+\.\s/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length > 0) {
      tokens.push({ type: "paragraph", lines: paraLines });
    }
  }

  return tokens;
}

// ─── Render tokens to JSX ─────────────────────────────────────────────────────
function renderToken(token: Token, idx: number, isStreaming: boolean): React.ReactNode {
  const baseKey = `block-${idx}`;

  switch (token.type) {
    case "heading": {
      const cls: Record<number, string> = {
        1: "text-xl font-bold text-char leading-tight",
        2: "text-lg font-bold text-char leading-tight",
        3: "text-base font-semibold text-brand",
        4: "text-sm font-semibold text-brand",
        5: "text-sm font-semibold text-char/90",
        6: "text-sm font-medium text-stone",
      };
      return <div key={baseKey} className={cls[token.level]}>{parseInline(token.text, baseKey)}</div>;
    }

    case "hr":
      return <hr key={baseKey} className="border-line" />;

    case "blockquote":
      return (
        <blockquote key={baseKey} className="border-l-4 border-brand pl-4 py-0.5 bg-brand/[0.06] rounded-r-lg">
          {token.lines.map((l, j) => (
            <p key={`${baseKey}-p-${j}`} className="text-sm text-char/90 leading-relaxed">
              {parseInline(l, `${baseKey}-l-${j}`)}
            </p>
          ))}
        </blockquote>
      );

    case "codeblock":
      return (
        <CodeBlock
          key={baseKey}
          lang={token.lang}
          code={token.code}
          isStreaming={isStreaming}
          closed={token.closed}
        />
      );

    case "ul":
      return (
        <ul key={baseKey} className="space-y-2 pl-1">
          {token.items.map((item, j) => (
            <li key={`${baseKey}-li-${j}`} className="flex items-start gap-2.5 text-sm text-char leading-relaxed">
              <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
              <span>{parseInline(item, `${baseKey}-item-${j}`)}</span>
            </li>
          ))}
        </ul>
      );

    case "ol":
      return (
        <ol key={baseKey} className="space-y-2.5 pl-1">
          {token.items.map((item, j) => (
            <li key={`${baseKey}-li-${j}`} className="flex items-start gap-2.5 text-sm text-char leading-relaxed">
              <span className="shrink-0 min-w-[22px] h-[22px] rounded-full bg-brand/12 text-brand text-xs flex items-center justify-center font-bold mt-0.5">
                {token.start + j}
              </span>
              <span className="flex-1">{parseInline(item, `${baseKey}-item-${j}`)}</span>
            </li>
          ))}
        </ol>
      );

    case "table":
      return <TableBlock key={baseKey} headers={token.headers} rows={token.rows} baseKey={baseKey} />;

    case "paragraph":
      return (
        <p key={baseKey} className="text-sm leading-[1.75] text-char">
          {token.lines.flatMap((line, j) => {
            // Because we pass the line index 'j', the keys will NEVER duplicate in the flatMap
            const parsed = parseInline(line, `${baseKey}-line-${j}`);
            return j < token.lines.length - 1 ? [...parsed, " "] : parsed;
          })}
        </p>
      );

    default:
      return null;
  }
}

// ─── Main exported component ──────────────────────────────────────────────────
interface MarkdownProps {
  content: string;
  isStreaming?: boolean;
}

export default function Markdown({ content, isStreaming = false }: MarkdownProps) {
  const tokens = tokenize(content);

  return (
    <div className="flex flex-col gap-3">
      {tokens.map((token, idx) => renderToken(token, idx, isStreaming))}
      {isStreaming && (
        <span className="inline-block w-0.5 h-4 bg-brand ml-0.5 animate-pulse align-middle" />
      )}
    </div>
  );
}