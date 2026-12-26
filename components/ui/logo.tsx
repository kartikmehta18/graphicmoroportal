import { cn } from "@/lib/cn";

/** Sun rising over two update lines. */
export const LogoMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
    <path d="M7 17a9 9 0 0 1 18 0Z" fill="#FACC15" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <path d="M16 3v2.5M5.4 7.4l1.8 1.8M26.6 7.4l-1.8 1.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M4 21.5h24M9 27h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);
