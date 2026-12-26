/** Spreadsheets run cells that start with these characters as formulas; a leading apostrophe turns them into text. */
const RISKY = /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/;
export function csvCell(v: string | number): string {
  if (typeof v === "number") return String(v);
  const safe = RISKY.test(v) ? `'${v}` : v;
  return /[",\r\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
/** The leading mark tells Excel the file is UTF-8. */
export const toCsv = (rows: (string | number)[][]) => `\uFEFF${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
