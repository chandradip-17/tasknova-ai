const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Shortens text to `max` UTF-16 units without splitting an emoji or a combined letter, which Postgres would refuse to store. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = "";
  for (const { segment } of letters.segment(text)) {
    if (out.length + segment.length > max - 1) break;
    out += segment;
  }
  return `${out.trimEnd()}…`;
}
