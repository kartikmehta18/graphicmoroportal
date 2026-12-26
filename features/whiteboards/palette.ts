import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
interface Tone { /** Notes and shapes. */ fill: string; edge: string; /** Outlines, arrows, pen and loose text. */ line: string }
export interface Palette { canvas: string; surface: string; border: string; ink: string; soft: string; danger: string; tones: Record<string, Tone> }

/** Items store a color name, so the same board reads well in both themes. */
export const TONES: { id: string; label: string }[] = [
  { id: "yellow", label: "Yellow" }, { id: "orange", label: "Orange" }, { id: "red", label: "Red" }, { id: "green", label: "Green" },
  { id: "blue", label: "Blue" }, { id: "purple", label: "Purple" }, { id: "ink", label: "Plain" },
];
export const PALETTE: Record<Theme, Palette> = {
  light: {
    canvas: "#fafafa", surface: "#ffffff", border: "#d2d2d2", ink: "#1e1e1e", soft: "#666666", danger: "#c22a1f",
    tones: {
      yellow: { fill: "#fef3c0", edge: "#ead88a", line: "#8a6400" }, orange: { fill: "#ffe6d1", edge: "#efc4a0", line: "#b4540a" }, red: { fill: "#fde4e2", edge: "#eeb8b3", line: "#c22a1f" },
      green: { fill: "#dcf2e1", edge: "#aed6b8", line: "#2f7a43" }, blue: { fill: "#dfebfb", edge: "#b0cbee", line: "#2f6db5" }, purple: { fill: "#ece3f8", edge: "#cdb9e8", line: "#7a4bb0" }, ink: { fill: "#ffffff", edge: "#d2d2d2", line: "#1e1e1e" },
    },
  },
  dark: {
    canvas: "#181818", surface: "#232323", border: "#4a4a4a", ink: "#f4f4f4", soft: "#a3a3a3", danger: "#f27a6e",
    tones: {
      yellow: { fill: "#463a0c", edge: "#6f5d18", line: "#facc15" }, orange: { fill: "#4a2a12", edge: "#77481f", line: "#fb9a4b" }, red: { fill: "#4a201c", edge: "#793832", line: "#f27a6e" },
      green: { fill: "#183d28", edge: "#2f6646", line: "#63cf8e" }, blue: { fill: "#1b344f", edge: "#345a83", line: "#7ab6f5" }, purple: { fill: "#36274e", edge: "#5a437f", line: "#ba9af0" }, ink: { fill: "#2b2b2b", edge: "#555555", line: "#e4e4e4" },
    },
  },
};
export const toneOf = (p: Palette, color: string) => (Object.hasOwn(p.tones, color) ? p.tones[color] : p.tones.ink);

const watch = (cb: () => void) => { const o = new MutationObserver(cb); o.observe(document.documentElement, { attributeFilter: ["data-theme"] }); return () => o.disconnect(); };
export const useTheme = () => useSyncExternalStore<Theme>(watch, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"), () => "light");
