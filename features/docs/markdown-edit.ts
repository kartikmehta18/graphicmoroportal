/** Text edits behind the formatting toolbar. Pure, so they are easy to test. */
export interface Selected { text: string; start: number; end: number }
/** Replace from..to with insert, then select start..end. */
export interface Change { from: number; to: number; insert: string; start: number; end: number }
export type Format = "bold" | "italic" | "code" | "link" | "h1" | "h2" | "h3" | "bullets" | "numbers" | "checklist" | "quote";

const BLOCK = /^(\s*)(#{1,6}\s+|[-*]\s\[[ xX]\]\s|[-*]\s+|\d+[.)]\s+|>\s?)/;
const PREFIX: Partial<Record<Format, { is: RegExp; add: (i: number) => string }>> = {
  h1: { is: /^#\s/, add: () => "# " },
  h2: { is: /^##\s/, add: () => "## " },
  h3: { is: /^###\s/, add: () => "### " },
  bullets: { is: /^\s*[-*]\s(?!\[[ xX]\]\s)/, add: () => "- " },
  numbers: { is: /^\s*\d+[.)]\s/, add: (i) => `${i + 1}. ` },
  checklist: { is: /^\s*[-*]\s\[[ xX]\]\s/, add: () => "- [ ] " },
  quote: { is: /^>/, add: () => "> " },
};

function trimmed({ text, start, end }: Selected) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { start, end };
}
function wrap(sel: Selected, mark: string, placeholder: string): Change {
  const { text } = sel;
  const { start, end } = trimmed(sel);
  const n = mark.length;
  const run = (from: number, step: 1 | -1) => { let c = 0; while (text[from + c * step] === "*") c++; return c; };
  const marked = text.slice(start - n, start) === mark && text.slice(end, end + n) === mark;
  // One asterisk next to a bold marker is part of the bold, not italic.
  const own = mark !== "*" || (run(start - 1, -1) % 2 === 1 && run(end, 1) % 2 === 1);
  if (start >= n && marked && own) return { from: start - n, to: end + n, insert: text.slice(start, end), start: start - n, end: end - n };
  const inner = text.slice(start, end) || placeholder;
  return { from: start, to: end, insert: mark + inner + mark, start: start + n, end: start + n + inner.length };
}
function prefix({ text, start, end }: Selected, format: Format): Change {
  const { is, add } = PREFIX[format]!;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const stop = text.indexOf("\n", last);
  const to = stop < 0 ? text.length : stop;
  const rows = text.slice(from, to).split("\n");
  const filled = rows.filter((r) => r.trim());
  const off = filled.length > 0 && filled.every((r) => is.test(r));
  let n = 0;
  const out = rows.map((r) => {
    if (!r.trim() && rows.length > 1) return r;
    const bare = r.replace(BLOCK, "");
    return off ? bare : add(n++) + bare;
  });
  const insert = out.join("\n");
  if (rows.length > 1) return { from, to, insert, start: from, end: from + insert.length };
  const caret = Math.max(from, start + insert.length - (to - from));
  return { from, to, insert, start: caret, end: Math.max(caret, end + insert.length - (to - from)) };
}

export function applyFormat(sel: Selected, format: Format): Change {
  if (format === "bold") return wrap(sel, "**", "bold text");
  if (format === "italic") return wrap(sel, "*", "italic text");
  if (format === "code") {
    const picked = sel.text.slice(sel.start, sel.end);
    if (!picked.includes("\n")) return wrap(sel, "`", "code");
    const lead = sel.start > 0 && sel.text[sel.start - 1] !== "\n" ? "\n" : "";
    const body = picked.replace(/\n$/, "");
    const at = sel.start + lead.length + 4;
    return { from: sel.start, to: sel.end, insert: `${lead}\`\`\`\n${body}\n\`\`\`${picked.endsWith("\n") ? "\n" : ""}`, start: at, end: at + body.length };
  }
  if (format === "link") {
    const { start, end } = trimmed(sel);
    const picked = sel.text.slice(start, end);
    if (/^https?:\/\/\S+$/.test(picked)) return { from: start, to: end, insert: `[link text](${picked})`, start: start + 1, end: start + 10 };
    const label = picked || "link text";
    const url = start + label.length + 3;
    return { from: start, to: end, insert: `[${label}](https://)`, start: url, end: url + 8 };
  }
  return prefix(sel, format);
}

/** Enter inside a list or quote starts the next item; Enter on an empty item ends the list. */
export function continueBlock({ text, start, end }: Selected): Change | null {
  if (start !== end) return null;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const before = text.slice(from, start);
  const m = /^(\s*)(?:([-*]) \[[ xX]\] |([-*]) |(\d+)([.)]) |(> ))/.exec(before);
  if (!m || (text.slice(0, from).match(/^```/gm)?.length ?? 0) % 2) return null;
  if (before.length === m[0].length && (text[start] ?? "\n") === "\n") return { from, to: start, insert: "", start: from, end: from };
  const next = m[2] ? `${m[2]} [ ] ` : m[3] ? `${m[3]} ` : m[4] ? `${Number(m[4]) + 1}${m[5]} ` : "> ";
  const insert = `\n${m[1]}${next}`;
  return { from: start, to: start, insert, start: start + insert.length, end: start + insert.length };
}

export const toggleCheckbox = (text: string, line: number) =>
  text.replace(/\r/g, "").split("\n").map((l, i) => (i === line ? l.replace(/\[([ xX])\]/, (_, c: string) => (c === " " ? "[x]" : "[ ]")) : l)).join("\n");
