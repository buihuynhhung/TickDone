export function focusLabel(sec: number): string {
  const minutes = Math.round(Math.max(0, sec) / 60);
  return `${Math.floor(minutes / 60)}h${minutes % 60}m`;
}

export function shortFocus(sec: number): string {
  if (sec <= 0) return "0m";
  if (sec < 60) return `${Math.round(sec)}s`;
  const minutes = Math.round(sec / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "0 from yesterday" with the direction of the change, formatted by the caller. */
export function delta(
  now: number,
  previous: number,
  suffix: string,
  format: (value: number) => string = (value) => String(value),
): { text: string; direction: -1 | 0 | 1 } {
  const diff = now - previous;
  const direction = diff > 0 ? 1 : diff < 0 ? -1 : 0;
  return { text: `${format(Math.abs(diff))} from ${suffix}`, direction };
}
