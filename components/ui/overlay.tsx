"use client";
import { createContext, use, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "./controls";

const CloseContext = createContext<() => void>(() => {});
/** Closes the nearest Popover or Menu. */
export const useClosePopover = () => use(CloseContext);

interface PopoverProps {
  /** Renders the button. Spread `props` on it. */
  trigger: (props: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "dialog" | "menu" }) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
  role?: "dialog" | "menu";
  label?: string;
  /** Classes for the inline wrapper around the trigger. */
  wrapperClassName?: string;
}
export function Popover({ trigger, children, align = "start", className, role = "dialog", label, wrapperClassName }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const close = () => {
    setOpen(false);
    // It may close after a slow save. Someone who is typing elsewhere by then keeps their focus.
    const at = document.activeElement;
    if (at && at !== document.body && !at.closest("[data-floating]")) return;
    anchor.current?.querySelector<HTMLElement>("button,[tabindex]")?.focus({ preventScroll: true });
  };
  return (
    <span ref={anchor} className={cn("inline-flex min-w-0", wrapperClassName)}>
      {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": role })}
      {open && (
        <Floating anchor={anchor} align={align} onClose={close} onOutside={() => setOpen(false)} className={className} role={role} label={label}>
          <CloseContext value={close}>{children}</CloseContext>
        </Floating>
      )}
    </span>
  );
}

function Floating({ anchor, align, onClose, onOutside, className, role, label, children }: {
  anchor: React.RefObject<HTMLElement | null>; align: "start" | "end"; onClose: () => void; onOutside: () => void; className?: string; role: string; label?: string; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const outside = useEffectEvent(onOutside);

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = box.current;
      if (!a || !el) return;
      const { offsetWidth: w, offsetHeight: h } = el;
      const below = window.innerHeight - a.bottom - 12;
      const top = below < h && a.top > below ? Math.max(8, a.top - h - 6) : a.bottom + 6;
      const left = align === "end" ? a.right - w : a.left;
      el.style.top = `${Math.max(8, Math.min(top, window.innerHeight - h - 8))}px`;
      el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, align]);

  useEffect(() => {
    const el = box.current;
    (el?.querySelector<HTMLElement>("[data-autofocus],input,textarea") ?? el?.querySelector<HTMLElement>("button,a") ?? el)?.focus({ preventScroll: true });
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      // Ignore clicks in a popover opened from inside this one.
      if (!el?.contains(t) && !anchor.current?.contains(t) && !t.closest?.("[data-floating]")) outside();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [anchor]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    } else if (e.key === "Tab" && role === "menu") {
      onOutside();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = [...(box.current?.querySelectorAll<HTMLElement>("[data-item]:not(:disabled)") ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (e.key === "ArrowDown" ? 1 : i < 0 ? 0 : -1) + items.length) % items.length].focus();
    }
  };
  return createPortal(
    <div ref={box} data-floating role={role} aria-label={label} tabIndex={-1} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}
      className={cn("animate-pop fixed z-[70] max-h-[min(28rem,calc(100vh-1rem))] max-w-[calc(100vw-1rem)] min-w-44 overflow-y-auto rounded-xl border border-line bg-surface p-1 text-ink shadow-pop outline-none", className)}>
      {children}
    </div>,
    document.body,
  );
}

/** A Popover with menu semantics. Fill it with MenuItem. */
export const Menu = (p: Omit<PopoverProps, "role">) => <Popover {...p} role="menu" />;

export function MenuItem({ icon: Icon, children, onSelect, danger, selected, disabled, keepOpen, before }: {
  icon?: LucideIcon; children: ReactNode; onSelect: () => void; danger?: boolean; selected?: boolean; disabled?: boolean; keepOpen?: boolean; before?: ReactNode;
}) {
  const close = useClosePopover();
  return (
    <button type="button" data-item role="menuitem" disabled={disabled} aria-current={selected || undefined}
      onClick={() => { if (!keepOpen) close(); onSelect(); }}
      className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] outline-none hover:bg-sunken focus-visible:bg-sunken disabled:opacity-40", danger && "text-danger")}>
      {before ?? (Icon && <Icon className="size-4 shrink-0 opacity-70" aria-hidden />)}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
    </button>
  );
}
export const MenuSeparator = () => <div role="separator" className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <p className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-ink-3">{children}</p>;

/** Modal. Render it only while open: `{open && <Dialog …/>}`. */
export function Dialog({ title, onClose, children, footer, width = "max-w-md", hideTitle }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: string; hideTitle?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  // Focus falls to the page when the focused button disappears; Escape still has to close the top dialog then.
  const onLostEscape = useEffectEvent((e: globalThis.KeyboardEvent) => {
    if (e.key !== "Escape" || document.activeElement !== document.body) return;
    if ([...document.querySelectorAll("[data-dialog]")].at(-1) !== box.current) return;
    e.stopImmediatePropagation();
    onClose();
  });
  useEffect(() => {
    const cb = (e: globalThis.KeyboardEvent) => onLostEscape(e);
    document.addEventListener("keydown", cb);
    return () => document.removeEventListener("keydown", cb);
  }, []);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[data-autofocus],input,textarea,select") ?? el).focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    if (e.key !== "Tab" || !box.current?.contains(e.target as Node)) return;
    const f = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea,select,[tabindex="0"]')];
    if (!f.length) return;
    const edge = e.shiftKey ? f[0] : f[f.length - 1];
    if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:pt-[12vh]" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div ref={box} data-dialog role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={cn("animate-pop w-full rounded-2xl border border-line bg-surface shadow-pop outline-none", width)}>
        <div className={cn("flex items-center justify-between gap-3 px-5 pt-4", hideTitle && "sr-only")}>
          <h2 id={id} className="font-display text-lg font-semibold">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className={hideTitle ? undefined : "px-5 py-4"}>{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel: string; onConfirm: () => Promise<unknown> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); onClose(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose} footer={<><Button onClick={onClose} data-autofocus>Cancel</Button><Button variant="danger" busy={busy} onClick={run}>{confirmLabel}</Button></>}>
      <div className="text-sm text-ink-2">{children}</div>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
