import type { CSSProperties } from "react";
import { format } from "date-fns";
import type { Countdown, CountdownType } from "../../types";
import { parseStamp } from "../../format";

export type CountdownTheme = { id: string; name: string; background: string };
export type CountdownImage = { id: string; name: string; src: string };

/** Bundled from TickTick's public countdown presets so the local picker matches. */
export const COUNTDOWN_IMAGES: CountdownImage[] = [
  { id: "bouquets", name: "Bouquets", src: "/countdown/preset_bouquets.jpg" },
  { id: "countdown", name: "Hourglass", src: "/countdown/preset_countdown.jpg" },
  { id: "birthday", name: "Birthday cake", src: "/countdown/preset_birthday.jpg" },
  { id: "holiday", name: "Balloons", src: "/countdown/preset_holiday.jpg" },
  { id: "ring", name: "Rings", src: "/countdown/preset_ring.jpg" },
  { id: "anniversary", name: "Anniversary table", src: "/countdown/preset_anniversary.jpg" },
  { id: "daisy", name: "Daisy", src: "/countdown/preset_daisy.jpg" },
  { id: "wave", name: "Ocean", src: "/countdown/preset_wave.jpg" },
  { id: "ripples", name: "Ripples", src: "/countdown/preset_ripples.jpg" },
];

/** Card backgrounds. Plain keeps the app card colour and uses the accent colour
 *  for the number; every other theme paints the whole card. */
export const THEMES: CountdownTheme[] = [
  { id: "plain", name: "Plain", background: "" },
  { id: "aurora", name: "Aurora", background: "linear-gradient(150deg, #1e3a8a 0%, #3b82f6 58%, #60a5fa 100%)" },
  { id: "sunset", name: "Sunset", background: "linear-gradient(150deg, #7c2d12 0%, #ea580c 58%, #f59e0b 100%)" },
  { id: "rose", name: "Rose", background: "linear-gradient(150deg, #831843 0%, #be123c 58%, #f43f5e 100%)" },
  { id: "violet", name: "Violet", background: "linear-gradient(150deg, #4c1d95 0%, #6d28d9 58%, #8b5cf6 100%)" },
  { id: "ocean", name: "Ocean", background: "linear-gradient(150deg, #134e4a 0%, #0f766e 55%, #0891b2 100%)" },
  { id: "forest", name: "Forest", background: "linear-gradient(150deg, #14532d 0%, #166534 55%, #16a34a 100%)" },
  { id: "blossom", name: "Blossom", background: "linear-gradient(150deg, #701a75 0%, #a21caf 55%, #d946ef 100%)" },
  { id: "ember", name: "Ember", background: "linear-gradient(150deg, #450a0a 0%, #991b1b 55%, #dc2626 100%)" },
  { id: "graphite", name: "Graphite", background: "linear-gradient(150deg, #0f172a 0%, #1e293b 55%, #475569 100%)" },
];

export const ACCENT_COLORS = [
  "#4772FA",
  "#3DBA8B",
  "#F5A623",
  "#FF5A5F",
  "#B07CFF",
  "#FF8FB1",
  "#5AC8FA",
  "#9A9A9A",
];

export const COUNTDOWN_TYPES: { id: CountdownType; label: string; icon: string }[] = [
  { id: "holiday", label: "Holiday", icon: "🎉" },
  { id: "birthday", label: "Birthday", icon: "🎂" },
  { id: "anniversary", label: "Anniversary", icon: "💍" },
  { id: "countdown", label: "Countdown", icon: "⏳" },
];

export const TYPE_ICONS: Record<CountdownType, string[]> = {
  holiday: ["🎉", "🎄", "🎆", "🎁", "🌸", "🕯️", "🧧", "🎃"],
  birthday: ["🎂", "🥳", "🎈", "💝", "🍰", "🐣", "🕯️", "✨"],
  anniversary: ["💍", "❤️", "💐", "🥂", "🏡", "✨", "💞", "📸"],
  countdown: ["⏳", "✈️", "🏖️", "📚", "💼", "🎯", "🏁", "📅"],
};

export function themeById(id: string): CountdownTheme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export function imageFor(item: Pick<Countdown, "style" | "image">): string | null {
  return item.style === "image" && item.image ? item.image : null;
}

export function isImage(item: Pick<Countdown, "style" | "image">): boolean {
  return imageFor(item) !== null;
}

export function backgroundFor(item: Pick<Countdown, "style" | "color" | "image">): string | null {
  const image = imageFor(item);
  if (image) return `#1b1b1b url("${image}") center/cover no-repeat`;
  if (item.style === "custom") return /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : null;
  const theme = themeById(item.style);
  return theme.background || null;
}

function channels(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

export function hexAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return `rgba(91, 124, 250, ${alpha})`;
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Perceived lightness, used to flip foreground text on custom solid colours. */
export function isLight(hex: string): boolean {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55;
}

export function isThemed(item: Pick<Countdown, "style" | "color" | "image">): boolean {
  return backgroundFor(item) !== null;
}

export function cardVars(item: Pick<Countdown, "style" | "color" | "days" | "image">): CSSProperties {
  const image = isImage(item);
  const themed = isThemed(item);
  const light = !image && themed && item.style === "custom" && isLight(item.color);
  const fg = light ? "#1c1c1c" : "#ffffff";
  const number = image ? "#ffffff" : themed ? fg : item.days < 0 ? "#3dba8b" : item.color;
  return {
    background: backgroundFor(item) ?? "var(--card)",
    color: themed ? fg : "var(--text)",
    "--cd-fg": themed ? fg : "var(--text)",
    "--cd-muted": image ? "rgba(255,255,255,.82)" : themed ? (light ? "rgba(28,28,28,.62)" : "rgba(255,255,255,.76)") : "var(--muted)",
    "--cd-chip": image ? "rgba(0,0,0,.26)" : themed ? (light ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.18)") : hexAlpha(item.color, 0.16),
    "--cd-action": image ? "rgba(0,0,0,.3)" : themed ? (light ? "rgba(0,0,0,.12)" : "rgba(0,0,0,.26)") : "rgba(255,255,255,.07)",
    "--cd-action-hover": image ? "rgba(0,0,0,.5)" : themed ? (light ? "rgba(0,0,0,.22)" : "rgba(0,0,0,.42)") : "rgba(255,255,255,.16)",
    "--cd-ring": image ? "rgba(255,255,255,.18)" : themed ? (light ? "rgba(0,0,0,.14)" : "rgba(255,255,255,.2)") : "rgba(255,255,255,.05)",
    "--cd-accent": number,
  } as CSSProperties;
}

export function detailVars(item: Countdown): CSSProperties {
  const base = cardVars(item);
  if (isThemed(item)) return base;
  return {
    ...base,
    background: `radial-gradient(120% 70% at 50% 0%, ${hexAlpha(item.color, 0.3)}, transparent 62%), #151515`,
  };
}

export function isPast(item: Countdown): boolean {
  return item.days < 0;
}

export function countdownDate(item: Countdown): string {
  return format(parseStamp(item.nextDate), "dd/MM/yyyy");
}

export function countdownLabel(item: Countdown): string {
  if (item.days === 0) return "Today";
  const days = Math.abs(item.days);
  const unit = days === 1 ? "Day" : "Days";
  return `${unit} ${isPast(item) ? "since" : "until"} ${countdownDate(item)}`;
}

export function monthParts(item: Countdown): { months: number; days: number } {
  const today = parseStamp(format(new Date(), "yyyy-MM-dd"));
  const target = parseStamp(item.nextDate);
  const from = isPast(item) ? target : today;
  const to = isPast(item) ? today : target;
  let months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  if (to.getDate() < from.getDate()) months -= 1;
  months = Math.max(0, months);
  const anchor = new Date(from.getFullYear(), from.getMonth() + months, from.getDate());
  const days = Math.max(0, Math.round((to.getTime() - anchor.getTime()) / 86400000));
  return { months, days };
}
