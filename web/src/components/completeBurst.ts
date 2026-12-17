import type { Priority } from "../types";

/** Used only if the live theme does not resolve a border colour for the checkbox. */
const FALLBACK: Record<Priority, string> = {
  high: "#ff5a5f",
  medium: "#f5a623",
  low: "#5b7cfa",
  none: "#9a9a9a",
};

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const DOTS = 12;
const LIFETIME_MS = 720;

/**
 * One-shot flourish for completing a task: a ring plus a ring of dots that
 * fly outward from the centre of the checkbox. The layer is fixed positioned
 * and pointer-transparent, so it never affects layout and survives the task
 * row unmounting when the list refetches.
 */
export function playCompleteBurst(anchor: HTMLElement, priority: Priority) {
  if (!anchor.isConnected) return;

  const reduced = Boolean(window.matchMedia?.(REDUCED_MOTION).matches);
  const rect = anchor.getBoundingClientRect();
  const color = window.getComputedStyle(anchor).borderTopColor || FALLBACK[priority];

  const layer = document.createElement("div");
  layer.className = reduced ? "burst-layer calm" : "burst-layer";
  layer.style.left = `${rect.left + rect.width / 2}px`;
  layer.style.top = `${rect.top + rect.height / 2}px`;
  layer.style.setProperty("--burst", color);

  const ring = document.createElement("span");
  ring.className = "burst-ring";
  layer.appendChild(ring);

  // Reduced motion keeps the feedback but halves the travel and the dot count.
  const dots = reduced ? DOTS / 2 : DOTS;
  const spread = reduced ? 0.6 : 1;

  for (let index = 0; index < dots; index += 1) {
    const angle = (index / dots) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
    const reach = (17 + Math.random() * 16) * spread;
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach;

    const dot = document.createElement("span");
    dot.className = "burst-dot";
    dot.style.setProperty("--size", `${2 + Math.random() * 2.4}px`);
    // Mid keyframe pulls each dot slightly inward and up before it settles,
    // which reads as a small puff rather than a straight radial star.
    dot.style.setProperty("--mx", `${x * 0.62}px`);
    dot.style.setProperty("--my", `${y * 0.62 - 3}px`);
    dot.style.setProperty("--x", `${x}px`);
    dot.style.setProperty("--y", `${y - 2}px`);
    dot.style.setProperty("--delay", `${Math.random() * 45}ms`);
    layer.appendChild(dot);
  }

  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), LIFETIME_MS);
}
