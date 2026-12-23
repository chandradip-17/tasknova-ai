import { clip } from "./text";
import type { CalendarEvent, ScheduleBlock, Task } from "./types";

/**
 * Calendar interchange via iCalendar (RFC 5545). Import and export work with Google,
 * Apple and Outlook today without OAuth. Live two-way sync would be another
 * producer of the same CalendarEvent rows.
 */
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const unescape = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

/** Lines longer than 75 octets must be folded. */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 74) {
    let cut = Math.min(74, rest.length);
    while (new TextEncoder().encode(rest.slice(0, cut)).length > 74) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  return [...out, rest].join("\r\n");
}

export function toIcs(blocks: Pick<ScheduleBlock, "id" | "title" | "kind" | "starts_at" | "ends_at">[], deadlines: Pick<Task, "id" | "title" | "due_at">[], now: Date): string {
  const event = (uid: string, title: string, start: string, end: string) =>
    ["BEGIN:VEVENT", `UID:${uid}@tasknova`, `DTSTAMP:${stamp(now.toISOString())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${escape(title)}`, "END:VEVENT"].map(fold);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TASKNOVA//Planner//EN", "CALSCALE:GREGORIAN",
    ...blocks.filter((b) => b.kind === "task").flatMap((b) => event(b.id, b.title, b.starts_at, b.ends_at)),
    ...deadlines.filter((t) => t.due_at).flatMap((t) => event(`due-${t.id}`, `Due: ${t.title}`, new Date(Date.parse(t.due_at!) - 15 * 60_000).toISOString(), t.due_at!)),
    "END:VCALENDAR", "",
  ].join("\r\n");
}

export type ImportedEvent = Pick<CalendarEvent, "title" | "starts_at" | "ends_at" | "external_id">;

/** Reads single timed events. All-day and recurring entries are counted as skipped rather than guessed at. */
export function parseIcs(source: string, toInstant: (local: string, tzid: string | null) => Date): { events: ImportedEvent[]; skipped: number } {
  const lines = source.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: ImportedEvent[] = [];
  let skipped = 0;
  let current: Record<string, { value: string; params: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = {};
    else if (line === "END:VEVENT") {
      const start = current && instant(current.DTSTART, toInstant);
      const end = current && instant(current.DTEND, toInstant);
      if (current && start && end && end > start && !current.RRULE && end.getTime() - start.getTime() <= 86_400_000)
        events.push({ title: clip(unescape(current.SUMMARY?.value ?? "Busy"), 300) || "Busy", starts_at: start.toISOString(), ends_at: end.toISOString(), external_id: (current.UID?.value ?? `${start.toISOString()}-${current.SUMMARY?.value ?? ""}`).slice(0, 300) });
      else skipped++;
      current = null;
    } else if (current) {
      const m = /^([A-Z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
      if (m) current[m[1]!] = { params: m[2]!, value: m[3]! };
    }
  }
  return { events, skipped };
}

function instant(field: { value: string; params: string } | undefined, toInstant: (local: string, tzid: string | null) => Date): Date | null {
  const m = field && /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(field.value);
  if (!m) return null;
  const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  const date = m[7] ? new Date(`${local}Z`) : toInstant(local, /TZID=([^;:]+)/.exec(field.params)?.[1] ?? null);
  return Number.isNaN(date.getTime()) ? null : date;
}
