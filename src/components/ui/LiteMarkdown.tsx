"use client";

import React from "react";

/**
 * Ultra-lightweight (~2 KB), zero-dependency, XSS-safe Markdown renderer.
 * Replaces react-markdown + remark-gfm (~148.5 KB) with pure React nodes.
 * Supports headings, bold, italic, inline code, fenced code blocks,
 * bullet/numbered lists, task checkboxes, blockquotes, links, and horizontal rules.
 */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, **bold**, *italic*, or [label](url)
  const regex =
    /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const k = `${keyPrefix}-${idx++}`;
    if (match[1] !== undefined) {
      nodes.push(<code key={k}>{match[1]}</code>);
    } else if (match[2] !== undefined) {
      nodes.push(<strong key={k}>{match[2]}</strong>);
    } else if (match[3] !== undefined) {
      nodes.push(<em key={k}>{match[3]}</em>);
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const href = match[5].trim();
      const safe =
        href.startsWith("https://") ||
        href.startsWith("http://") ||
        href.startsWith("/");
      if (safe) {
        nodes.push(
          <a
            key={k}
            href={href}
            target={href.startsWith("/") ? undefined : "_blank"}
            rel={href.startsWith("/") ? undefined : "noopener noreferrer"}
            className="underline decoration-emerald-500/60 underline-offset-2 hover:text-emerald-600 dark:hover:text-emerald-400"
          >
            {match[4]}
          </a>
        );
      } else {
        nodes.push(match[4]);
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function LiteMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing ```
      blocks.push(
        <pre key={`pre-${i}`}>
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          className="my-3 border-[var(--border-subtle)]"
        />
      );
      i++;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const inner = renderInline(text, `h-${i}`);
      if (level === 1) blocks.push(<h1 key={`h-${i}`}>{inner}</h1>);
      else if (level === 2) blocks.push(<h2 key={`h-${i}`}>{inner}</h2>);
      else blocks.push(<h3 key={`h-${i}`}>{inner}</h3>);
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-[var(--border-strong)] pl-3 text-[var(--text-secondary)] italic my-2"
        >
          {renderInline(quoteLines.join(" "), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list (- , * , + ) & GFM task checkboxes
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      const start = i;
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const raw = lines[i].trim().replace(/^[-*+]\s+/, "");
        const checkMatch = raw.match(/^\[(x|X| )\]\s+(.*)$/);
        if (checkMatch) {
          const checked = checkMatch[1].toLowerCase() === "x";
          items.push(
            <li key={`li-${i}`} className="list-none -ml-4 flex items-start gap-2">
              <span
                className={
                  checked
                    ? "text-emerald-600 dark:text-emerald-400 font-bold"
                    : "text-[var(--text-muted)]"
                }
              >
                {checked ? "☑" : "☐"}
              </span>
              <span className={checked ? "line-through opacity-75" : ""}>
                {renderInline(checkMatch[2], `cli-${i}`)}
              </span>
            </li>
          );
        } else {
          items.push(<li key={`li-${i}`}>{renderInline(raw, `li-${i}`)}</li>);
        }
        i++;
      }
      blocks.push(<ul key={`ul-${start}`}>{items}</ul>);
      continue;
    }

    // Ordered list (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const raw = lines[i].trim().replace(/^\d+\.\s+/, "");
        items.push(<li key={`oli-${i}`}>{renderInline(raw, `oli-${i}`)}</li>);
        i++;
      }
      blocks.push(<ol key={`ol-${start}`}>{items}</ol>);
      continue;
    }

    // Regular paragraph (merge consecutive non-special lines)
    const paraLines: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(```|#{1,4}\s+|[-*+]\s+|\d+\.\s+|>|(-{3,}|\*{3,}|_{3,})$)/.test(
        lines[i].trim()
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${start}`}>
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl, `p-${start}-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <>{blocks}</>;
}
