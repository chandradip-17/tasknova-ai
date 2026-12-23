import { describe, expect, it } from "vitest";
import { nextDue } from "@/core/engine/recurrence";
import { parseIcs, toIcs } from "@/core/ics";
import { fromLocalInput, parseQuickTask, toLocalInput } from "@/core/quick-parse";
import { safeNext } from "@/core/redirect";
import { addDays, atMinute, dayKey, minuteOfDay, weekStart } from "@/core/time";
import { iso, NOW, task } from "../helpers/fixtures";

describe("time zones", () => {
  it("uses the person's day, not UTC's", () => {
    expect(dayKey("2026-03-11T20:00:00Z", "Asia/Kolkata")).toBe("2026-03-12");
    expect(dayKey("2026-03-11T03:00:00Z", "America/New_York")).toBe("2026-03-10");
  });
  it("round-trips local times, including across a clock change", () => {
    for (const tz of ["UTC", "Asia/Kolkata", "America/New_York", "Europe/London", "Australia/Lord_Howe"])
      for (const day of ["2026-03-07", "2026-03-08", "2026-03-29", "2026-10-25", "2026-11-01"])
        for (const m of [0, 540, 1080, 1439]) expect([dayKey(atMinute(day, m, tz), tz), minuteOfDay(atMinute(day, m, tz), tz)], `${tz} ${day} ${m}`).toEqual([day, m]);
    expect(toLocalInput(fromLocalInput("2026-07-01T14:30", "America/New_York"), "America/New_York")).toBe("2026-07-01T14:30");
  });
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-03-15")).toBe("2026-03-09");
    expect(weekStart("2026-03-09")).toBe("2026-03-09");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("recurrence", () => {
  it("keeps the local hour across a clock change", () => {
    expect(nextDue("2026-03-07T14:00:00.000Z", "daily", new Date("2026-03-07T15:00:00Z"), "America/New_York")).toBe("2026-03-08T13:00:00.000Z");
  });
  it("skips weekends, clamps short months and never piles up missed occurrences", () => {
    expect(nextDue(iso("2026-03-13T17:00:00Z"), "weekdays", new Date("2026-03-13T18:00:00Z"), "UTC")).toBe("2026-03-16T17:00:00.000Z");
    expect(nextDue(iso("2026-01-31T17:00:00Z"), "monthly", new Date("2026-01-31T18:00:00Z"), "UTC")).toBe("2026-02-28T17:00:00.000Z");
    expect(nextDue(iso("2026-01-07T17:00:00Z"), "weekly", NOW, "UTC")).toBe("2026-03-18T17:00:00.000Z");
    expect(nextDue(null, "none", NOW, "UTC")).toBeNull();
  });
});

describe("quick add", () => {
  it("reads a sentence", () => {
    expect(parseQuickTask("Email Sam tomorrow 3pm !high #Admin 20m", NOW, "UTC")).toEqual({ title: "Email Sam", due_at: "2026-03-12T15:00:00.000Z", priority: "high", tags: ["admin"], estimate_minutes: 20 });
  });
  it("leaves ordinary words alone", () => {
    expect(parseQuickTask("Read chapter 12 of Monday's book", NOW, "UTC")).toMatchObject({ title: "Read chapter 12 of Monday's book", due_at: null });
    expect(parseQuickTask("Buy 2 tickets", NOW, "UTC")).toMatchObject({ title: "Buy 2 tickets", estimate_minutes: null });
  });
  it("moves a time that has passed to tomorrow", () => {
    expect(parseQuickTask("Call home 8am", NOW, "UTC").due_at).toBe("2026-03-12T08:00:00.000Z");
  });
});

describe("calendar files", () => {
  const local = (s: string, tz: string | null) => fromLocalInput(s, tz ?? "UTC") as unknown as Date && new Date(fromLocalInput(s, tz ?? "UTC")!);
  it("reads back what it writes, with long and awkward titles", () => {
    const title = `Résumé, draft; part \\ two — ${"é".repeat(80)}`;
    const file = toIcs([{ id: "b1", title, kind: "task", starts_at: iso("2026-03-11T09:00:00Z"), ends_at: iso("2026-03-11T10:00:00Z") }], [task({ title: "Hand in", due_at: iso("2026-03-12T17:00:00Z") })], NOW);
    for (const line of file.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(parseIcs(file, local).events.map((e) => [e.title, e.starts_at])).toEqual([[title, "2026-03-11T09:00:00.000Z"], ["Due: Hand in", "2026-03-12T16:45:00.000Z"]]);
  });
  it("honours time zones and counts what it can't represent", () => {
    const file = ["BEGIN:VEVENT", "UID:1", "SUMMARY:Standup", "DTSTART;TZID=America/New_York:20260311T090000", "DTEND;TZID=America/New_York:20260311T093000", "END:VEVENT", "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20260311", "END:VEVENT"].join("\n");
    expect(parseIcs(file, local)).toMatchObject({ skipped: 1, events: [{ starts_at: "2026-03-11T13:00:00.000Z" }] });
  });
});

it("only redirects within the site after sign-in", () => {
  expect(safeNext("/app/goals?x=1")).toBe("/app/goals?x=1");
  for (const bad of [null, "", "https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/a\r\nSet-Cookie: x"]) expect(safeNext(bad)).toBe("/app");
});
