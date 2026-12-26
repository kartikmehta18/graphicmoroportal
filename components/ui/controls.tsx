"use client";
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

const VARIANT = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
  danger: "bg-danger text-white dark:text-[#2a0c08] hover:opacity-90",
};
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANT;
  size?: "sm" | "md";
  icon?: LucideIcon;
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
}
export function Button({ variant = "secondary", size = "md", icon: Icon, busy, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3.5 text-sm",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className, active, type = "button", ...rest }: Omit<ButtonProps, "icon" | "variant" | "size" | "busy"> & { icon: LucideIcon; label: string; active?: boolean }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40", active && "bg-brand-soft text-brand-ink", className)}
      {...rest}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

const FIELD = "w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink transition-colors hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:opacity-60";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => <input className={cn(FIELD, "h-9", className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => <textarea className={cn(FIELD, "min-h-20 py-2 leading-relaxed", className)} {...p} />;
/** `sm` is as wide as its content, for toolbars. */
export const Select = ({ className, size = "md", ...p }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & { size?: "sm" | "md" }) =>
  <select className={cn(FIELD, size === "sm" ? "h-8! w-auto! pr-7 text-[13px]!" : "h-9 pr-8", className)} {...p} />;

/** Label + control + hint/error. The child function receives the ids to wire up. */
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13px] font-medium text-ink-2">{label}</label>
      {children({ id, "aria-describedby": note ? `${id}-n` : undefined, "aria-invalid": !!error || undefined })}
      {note && <p id={`${id}-n`} className={cn("text-xs", error ? "text-danger" : "text-ink-3")}>{note}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cn("tap relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-brand" : "bg-line-strong")}>
      <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
    </button>
  );
}

export const Spinner = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" className="flex items-center justify-center gap-2 p-8 text-sm text-ink-3"><Loader2 className="size-4 animate-spin" aria-hidden />{label}</div>
);

export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-6 py-14 text-center">
      {Icon && <Icon className="mb-1 size-7 text-ink-3" strokeWidth={1.5} aria-hidden />}
      <p className="font-display text-base font-semibold">{title}</p>
      {children && <p className="text-sm text-ink-3">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
export const ErrorNote = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{children}</p>;

/** Segmented control for switching views. */
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; icon?: LucideIcon }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 overflow-x-auto rounded-lg bg-sunken p-0.5">
      {items.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors", value === id ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink")}>
          {Icon && <Icon className="size-3.5" aria-hidden />}{text}
        </button>
      ))}
    </div>
  );
}
