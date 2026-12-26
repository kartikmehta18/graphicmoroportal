"use client";
import { useMemo } from "react";
import { CalendarDays, CircleDot, Coins, Hash, Link2, ListChecks, SquareCheck, Type, UserRound, type LucideIcon } from "lucide-react";
import { col } from "@/lib/data/core";
import { useLiveQuery } from "@/lib/live";
import type { CustomField, FieldOption, FieldType, FieldValue, Member, Task } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace-context";

export const TYPES: { id: FieldType; label: string; icon: LucideIcon }[] = [
  { id: "text", label: "Text", icon: Type },
  { id: "number", label: "Number", icon: Hash },
  { id: "money", label: "Money", icon: Coins },
  { id: "select", label: "Single choice", icon: CircleDot },
  { id: "multi", label: "Multiple choice", icon: ListChecks },
  { id: "date", label: "Date", icon: CalendarDays },
  { id: "checkbox", label: "Checkbox", icon: SquareCheck },
  { id: "url", label: "Link", icon: Link2 },
  { id: "person", label: "People", icon: UserRound },
];
export const typeOf = (t: FieldType) => TYPES.find((x) => x.id === t)!;
export const hasOptions = (t: FieldType) => t === "select" || t === "multi";
export const NONE = "none";

/** Drops documents that are not a field, and fills in what an older or odd one is missing. */
function clean(f: CustomField): CustomField | null {
  if (typeof f.name !== "string" || !TYPES.some((t) => t.id === f.type)) return null;
  const options = Array.isArray(f.options) ? f.options.filter((o) => typeof o?.id === "string" && typeof o.label === "string") : [];
  return { ...f, options, currency: typeof f.currency === "string" ? f.currency : "USD", spaceId: f.spaceId ?? null, order: Number(f.order) || 0 };
}
/** The workspace's fields in order. Pass a space to get only the ones its tasks have. */
export function useFields(spaceId?: string) {
  const { wid, uid } = useWorkspace();
  const { data, loading } = useLiveQuery<CustomField>(`fields/${wid}/${uid}`, () => col(wid, "fields"));
  const fields = useMemo(() => data.flatMap((f) => clean(f) ?? []).filter((f) => !spaceId || !f.spaceId || f.spaceId === spaceId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)), [data, spaceId]);
  return { fields, loading };
}
export function useCanEditField() {
  const { uid, isAdmin } = useWorkspace();
  return (f: CustomField) => isAdmin || f.createdBy === uid;
}

/* ---------- Values ---------- */
type Holder = Pick<Task, "custom">;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The value if it still makes sense for the field, else null. Removed options and values of the wrong kind count as empty. */
export function valueOf(t: Holder, f: CustomField): FieldValue {
  const v: unknown = t.custom?.[f.id];
  const known = (id: unknown) => f.options.some((o) => o.id === id);
  switch (f.type) {
    case "number": case "money": return typeof v === "number" && Number.isFinite(v) ? v : null;
    case "checkbox": return v === true ? true : null;
    case "select": return typeof v === "string" && known(v) ? v : null;
    case "date": return typeof v === "string" && DAY.test(v) ? v : null;
    case "multi": case "person": {
      const ids = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x && (f.type === "person" || known(x))) : [];
      // Choices read in the order they are set up, whatever order they were ticked in.
      return ids.length ? (f.type === "multi" ? f.options.filter((o) => ids.includes(o.id)).map((o) => o.id) : ids) : null;
    }
    default: return typeof v === "string" && v ? v : null;
  }
}
export const idsOf = (t: Holder, f: CustomField): string[] => { const v = valueOf(t, f); return Array.isArray(v) ? v : typeof v === "string" ? [v] : []; };
export const optionsOf = (t: Holder, f: CustomField): FieldOption[] => f.options.filter((o) => idsOf(t, f).includes(o.id));

const formats = new Map<string, Intl.NumberFormat>();
export function numberLabel(f: Pick<CustomField, "type" | "currency">, n: number): string {
  const key = f.type === "money" ? f.currency : "";
  let format = formats.get(key);
  if (!format) {
    try { format = new Intl.NumberFormat(undefined, key ? { style: "currency", currency: key, trailingZeroDisplay: "stripIfInteger" } : { maximumFractionDigits: 6 }); }
    catch { format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }); }
    formats.set(key, format);
  }
  return format.format(n);
}
/** "1,250.50" or "₹1,250" -> number, null when it is not one. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/^(-?)\s*\p{Sc}\s*/u, "$1").replace(/\s+/g, "");
  if (!/^-?(\d+|\d{1,3}(,\d{2,3})+)?(\.\d+)?$/.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/,/g, ""));
  return Math.abs(n) < 1e15 ? n : null;
}
/** Plain text for the value; dates stay yyyy-MM-dd. "" when empty. */
export function valueText(t: Holder, f: CustomField, person: (id: string) => Member): string {
  const v = valueOf(t, f);
  if (v === null) return "";
  if (typeof v === "number") return numberLabel(f, v);
  if (v === true) return "Yes";
  if (hasOptions(f.type)) return optionsOf(t, f).map((o) => o.label).join(", ");
  if (f.type === "person") return (v as string[]).map((id) => person(id).name).join(", ");
  return String(v);
}

/* ---------- Sorting, filtering and grouping ---------- */
export const FIELD = "field:";
export const DESC = ":desc";
/** The field behind a sort or group id such as "field:abc" or "field:abc:desc". */
export const fieldBy = (fields: CustomField[] | undefined, id: string) =>
  id.startsWith(FIELD) ? fields?.find((f) => f.id === id.slice(FIELD.length).replace(DESC, "")) : undefined;

/** Comparator for tasks. Empty ones always come last. */
export function byField(f: CustomField, desc: boolean, person: (id: string) => Member) {
  const key = (t: Task): string | number | null => {
    const v = valueOf(t, f);
    if (v === null) return null;
    if (v === true) return 0;
    if (hasOptions(f.type)) return f.options.findIndex((o) => o.id === idsOf(t, f)[0]);
    return f.type === "person" ? person(idsOf(t, f)[0]).name : (v as string | number);
  };
  return (a: Task, b: Task) => {
    const [x, y] = [key(a), key(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
    return desc ? -d : d;
  };
}
export const canFilter = (f: CustomField) => hasOptions(f.type) || f.type === "person" || f.type === "checkbox";
/** `picked` holds option or person ids, "yes" for a ticked box, or NONE for empty. Fields that are gone are ignored. */
export function passesFields(t: Task, picked: Record<string, string[]>, fields: CustomField[] = []) {
  return fields.every((f) => {
    const want = picked[f.id];
    if (!want?.length) return true;
    const has = f.type === "checkbox" ? (valueOf(t, f) ? ["yes"] : []) : idsOf(t, f);
    return has.length ? has.some((x) => want.includes(x)) : want.includes(NONE);
  });
}
