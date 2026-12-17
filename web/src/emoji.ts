/** First user-perceived character, so a ZWJ emoji is not cut in half. */
function firstGrapheme(value: string): string {
  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        locales?: string,
        options?: { granularity: "grapheme" },
      ) => { segment(input: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  if (Segmenter) {
    for (const part of new Segmenter(undefined, { granularity: "grapheme" }).segment(value)) return part.segment;
  }
  return Array.from(value)[0] ?? "";
}

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;

/**
 * Splits a leading emoji off a list name. The emoji is stored in the list's
 * `emoji` column and the remainder becomes the name, so the sidebar keeps
 * rendering icon + name without a duplicated prefix.
 */
export function splitLeadingEmoji(value: string): { emoji: string; name: string } {
  const trimmed = value.trim();
  if (!trimmed) return { emoji: "", name: "" };
  const first = firstGrapheme(trimmed);
  if (!EMOJI.test(first)) return { emoji: "", name: trimmed };
  return { emoji: first, name: trimmed.slice(first.length).trim() };
}
