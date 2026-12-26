"use client";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Small Markdown renderer. It builds React elements and never injects HTML, so text people type is safe.
 * Supports headings, lists, checkboxes, quotes, code, rules, bold, italic, strike, links and @[Name](uid) mentions.
 */
const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*)|(@\[[^\]\n]+\]\([\w-]+\))|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g;

function inline(text: string, depth = 0): ReactNode {
  if (depth > 3) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const t = m[0];
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1]) out.push(<code key={key}>{t.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(t.slice(2, -2), depth + 1)}</strong>);
    else if (m[3]) out.push(<s key={key}>{inline(t.slice(2, -2), depth + 1)}</s>);
    else if (m[4]) out.push(<em key={key}>{inline(t.slice(1, -1), depth + 1)}</em>);
    else if (m[5]) out.push(<span key={key} className="rounded bg-sun-soft px-1 font-medium text-sun-ink">@{t.slice(2, t.indexOf("]"))}</span>);
    else if (m[6]) out.push(<a key={key} href={t.slice(t.indexOf("](") + 2, -1)} target="_blank" rel="noopener noreferrer">{t.slice(1, t.indexOf("]"))}</a>);
    else out.push(<a key={key} href={t} target="_blank" rel="noopener noreferrer">{t}</a>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
const lines = (rows: string[]) => rows.map((r, i) => <Fragment key={i}>{i > 0 && <br />}{inline(r)}</Fragment>);

export function Markdown({ text, className, onToggle }: { text: string; className?: string; /** Called with the source line of a clicked checkbox. */ onToggle?: (line: number) => void }) {
  const src = text.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const take = (test: RegExp) => { const from = i; while (i < src.length && test.test(src[i])) i++; return src.slice(from, i); };
  while (i < src.length) {
    const key = i;
    const line = src[i];
    const h = /^(#{1,3})\s+(.*)/.exec(line);
    if (!line.trim()) i++;
    else if (line.startsWith("```")) {
      const from = ++i;
      while (i < src.length && !src[i].startsWith("```")) i++;
      out.push(<pre key={key}><code>{src.slice(from, i++).join("\n")}</code></pre>);
    } else if (h) {
      const Tag = (["h1", "h2", "h3"] as const)[h[1].length - 1];
      out.push(<Tag key={key}>{inline(h[2])}</Tag>);
      i++;
    } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) { out.push(<hr key={key} />); i++; }
    else if (/^>\s?/.test(line)) out.push(<blockquote key={key}>{lines(take(/^>\s?/).map((l) => l.replace(/^>\s?/, "")))}</blockquote>);
    else if (/^\s*[-*]\s\[[ xX]\]\s/.test(line)) {
      const from = i;
      out.push(
        <ul key={key} className="!list-none !pl-0">
          {take(/^\s*[-*]\s\[[ xX]\]\s/).map((l, n) => {
            const on = /\[[xX]\]/.test(l);
            const label = l.replace(/^\s*[-*]\s\[[ xX]\]\s/, "");
            return (
              <li key={n} className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 accent-brand" checked={on} readOnly={!onToggle} disabled={!onToggle} aria-label={label} onChange={() => onToggle?.(from + n)} />
                <span className={cn(on && "text-ink-3 line-through")}>{inline(label)}</span>
              </li>
            );
          })}
        </ul>,
      );
    } else if (/^\s*[-*]\s+/.test(line)) out.push(<ul key={key}>{take(/^\s*[-*]\s+(?!\[[ xX]\]\s)/).map((l, n) => <li key={n}>{inline(l.replace(/^\s*[-*]\s+/, ""))}</li>)}</ul>);
    else if (/^\s*\d+[.)]\s+/.test(line)) out.push(<ol key={key} start={parseInt(line.trim(), 10)}>{take(/^\s*\d+[.)]\s+/).map((l, n) => <li key={n}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>)}</ol>);
    else {
      const from = i++;
      while (i < src.length && src[i].trim() && !/^(#{1,3}\s|```|>|\s*[-*]\s|\s*\d+[.)]\s|-{3,}\s*$)/.test(src[i])) i++;
      out.push(<p key={key}>{lines(src.slice(from, i))}</p>);
    }
  }
  return <div className={cn("prose-gm", className)}>{out}</div>;
}
/** Markdown reduced to one plain line, for previews. */
export const plainText = (md: string) => md.replace(/@\[([^\]]+)\]\([\w-]+\)/g, "@$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`~#>]/g, "").replace(/\s+/g, " ").trim();
