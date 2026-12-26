/** Reads "1h 30m", "90m", "1.5h", "1:30" or plain minutes. Null when it makes no sense or is over `max` minutes. */
export function parseDuration(input: string, max = 24 * 60): number | null {
  const s = input.trim().toLowerCase().replace(",", ".");
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(s);
  const parts = /^(?:(\d+(?:\.\d+)?|\.\d+)\s*h(?:(?:ou)?rs?)?)?\s*(?:(\d+)\s*(?:m(?:in(?:ute)?s?)?)?)?$/.exec(s);
  let m: number;
  if (clock) m = Number(clock[1]) * 60 + Number(clock[2]);
  else if (/^\d*\.\d+$/.test(s)) m = Number(s) * 60;
  else if (s && parts) m = Number(parts[1] ?? 0) * 60 + Number(parts[2] ?? 0);
  else return null;
  m = Math.round(m);
  return m >= 1 && m <= max ? m : null;
}
export function clockLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}
