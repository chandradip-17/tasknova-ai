"use client";

import clsx from "clsx";
import { CornerDownLeft, Plus, Search, Settings, Sparkles, Target, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { openQuickAdd, openTask, useUi } from "@/client/ui-state";
import { useData } from "@/client/workspace";
import { Modal } from "../ui/primitives";
import { NAV } from "./nav";
import { STATUS_META } from "./task-bits";

interface Entry { id: string; label: string; detail?: string; icon: LucideIcon; run: () => void }

export function Palette() {
  const open = useUi((s) => s.palette);
  const close = () => useUi.setState({ palette: false });
  return <Modal open={open} onClose={close} title="Search and commands" hideTitle className="!mt-[12dvh] !w-[min(calc(100%-2rem),36rem)]">{open && <Body close={close} />}</Modal>;
}

function Body({ close }: { close: () => void }) {
  const router = useRouter();
  const tasks = useData((d) => d.tasks);
  const goals = useData((d) => d.goals);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const hit = (s: string) => q.split(/\s+/).every((w) => s.toLowerCase().includes(w));
    const pages: Entry[] = [
      { id: "new", label: "New task", icon: Plus, run: () => openQuickAdd() },
      { id: "goal", label: "Turn a goal into a plan", icon: Sparkles, run: () => router.push("/app/goals/new") },
      ...NAV.flatMap((g) => g.items).map((i) => ({ id: i.href, label: i.label, detail: i.keywords, icon: i.icon, run: () => router.push(i.href) })),
      { id: "settings", label: "Settings", icon: Settings, run: () => router.push("/app/settings") },
    ].filter((e) => !q || hit(`${e.label} ${"detail" in e ? e.detail : ""}`)).map((e) => ({ ...e, detail: undefined }));
    if (!q) return pages;
    const found = tasks.filter((t) => hit(`${t.title} ${t.tags.join(" ")} ${t.description}`)).sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at)).slice(0, 8);
    return [
      ...found.map((t) => ({ id: t.id, label: t.title, detail: STATUS_META[t.status].label, icon: STATUS_META[t.status].icon, run: () => openTask(t.id) })),
      ...goals.filter((g) => hit(g.title)).slice(0, 4).map((g) => ({ id: g.id, label: g.title, detail: "Goal", icon: Target, run: () => router.push(`/app/goals/${g.id}`) })),
      ...pages,
    ];
  }, [query, tasks, goals, router]);

  const current = Math.min(index, entries.length - 1);
  const choose = (e?: Entry) => { if (!e) return; close(); e.run(); };

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-5 text-ink-3" aria-hidden />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={entries[current] ? `p-${entries[current].id}` : undefined} aria-label="Search tasks, goals and pages"
          className="h-14 flex-1 bg-transparent text-base outline-none" placeholder="Search tasks, goals and pages" value={query}
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((current + 1) % entries.length); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((current - 1 + entries.length) % entries.length); }
            else if (e.key === "Enter") { e.preventDefault(); choose(entries[current]); }
          }}
        />
      </div>
      <ul id="palette-list" role="listbox" aria-label="Results" className="scroll-thin max-h-[22rem] overflow-y-auto p-2">
        {entries.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-3">No tasks, goals or pages match “{query}”.</li>}
        {entries.map((e, i) => (
          <li key={e.id} id={`p-${e.id}`} role="option" aria-selected={i === current} onMouseMove={() => setIndex(i)} onClick={() => choose(e)} className={clsx("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5", i === current && "bg-violet-soft")}>
            <e.icon className="size-4 shrink-0 text-ink-3" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{e.label}</span>
            {e.detail && <span className="text-[0.8125rem] text-ink-3">{e.detail}</span>}
            {i === current && <CornerDownLeft className="size-4 text-ink-3" aria-hidden />}
          </li>
        ))}
      </ul>
    </div>
  );
}
