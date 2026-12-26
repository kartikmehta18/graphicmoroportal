"use client";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { COLORS } from "@/lib/constants";

const SIZE = { xs: "size-5 text-[9px]", sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-12 text-base" };
export interface Person { id: string; name: string; photoURL: string | null }

export function Avatar({ person, size = "sm", className }: { person: Person; size?: keyof typeof SIZE; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const initials = person.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const color = COLORS[[...person.id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
  const showPhoto = person.photoURL && broken !== person.photoURL;
  return (
    <span title={person.name} className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none", SIZE[size], className)} style={showPhoto ? undefined : { background: color }}>
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- small remote avatars, already sized by Google
        <img src={person.photoURL!} alt={person.name} referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(person.photoURL)} />
      ) : (
        <><span aria-hidden>{initials}</span><span className="sr-only">{person.name}</span></>
      )}
    </span>
  );
}
export function AvatarStack({ people, max = 3, size = "sm" }: { people: Person[]; max?: number; size?: keyof typeof SIZE }) {
  return (
    <span className="inline-flex items-center -space-x-1.5">
      {people.slice(0, max).map((p) => <Avatar key={p.id} person={p} size={size} className="ring-2 ring-surface" />)}
      {people.length > max && <span className="pl-2.5 text-xs text-ink-3">+{people.length - max}</span>}
    </span>
  );
}
