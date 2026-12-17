import type { HabitSection } from "../../types";

export const SECTIONS: { key: HabitSection; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "other", label: "Others" },
];

export function sectionLabel(section: HabitSection): string {
  return SECTIONS.find((item) => item.key === section)?.label ?? "Others";
}

/** Colour swatches offered when a habit is created or edited. */
export const HABIT_COLORS = [
  "#4CAF50",
  "#97E38B",
  "#4772FA",
  "#6C8CFF",
  "#F5A623",
  "#FF6F6F",
  "#E05FA8",
  "#9B6BFF",
  "#25C2C2",
  "#8A8A8A",
];

/**
 * Dark ink on pale habit colours, white on saturated ones. The icon sits inside
 * a filled circle, so it has to stay readable on every swatch.
 */
export function inkFor(hex: string): string {
  const value = String(hex).replace("#", "");
  if (value.length !== 6) return "#fff";
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "rgba(0, 0, 0, 0.7)" : "#fff";
}

export function dayUnit(count: number): string {
  return count === 1 ? "Day" : "Days";
}
