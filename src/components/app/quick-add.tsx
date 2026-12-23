"use client";

import { Clock, Hash, Mic, MicOff, Timer } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "@/client/toast";
import { openTask, useUi } from "@/client/ui-state";
import { useVoice } from "@/client/voice";
import { run, usePrefs } from "@/client/workspace";
import { parseQuickTask } from "@/core/quick-parse";
import { formatClock, formatMinutes, relativeDay } from "@/core/time";
import { PRIORITIES, type Priority } from "@/core/types";
import { Badge, Button, IconButton, Modal, Segmented } from "../ui/primitives";
import { PRIORITY_META } from "./task-bits";

export function QuickAdd() {
  const open = useUi((s) => s.quickAdd);
  return <Modal open={open} onClose={() => useUi.setState({ quickAdd: false })} title="New task" className="!w-[min(calc(100%-2rem),38rem)]">{open && <Form />}</Modal>;
}

function Form() {
  const prefs = usePrefs();
  const defaults = useUi((s) => s.quickAddDefaults);
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<Priority | null>(null);
  const [busy, setBusy] = useState(false);
  const onVoice = useCallback((t: string) => setText(t), []);
  const voice = useVoice(onVoice);
  const parsed = useMemo(() => parseQuickTask(text, new Date(), prefs.timezone, prefs.work_end_min), [text, prefs.timezone, prefs.work_end_min]);
  const due = parsed.due_at ?? defaults.due_at ?? null;

  async function save(another: boolean) {
    if (!parsed.title) return toast.error("Give the task a title first.");
    setBusy(true);
    const saved = await run("createTask", {
      title: parsed.title, due_at: due, priority: priority ?? parsed.priority ?? "medium", tags: parsed.tags, goal_id: defaults.goal_id ?? null, milestone_id: defaults.milestone_id ?? null,
      ...(parsed.estimate_minutes ? { estimate_minutes: parsed.estimate_minutes } : {}),
    });
    setBusy(false);
    if (!saved) return;
    toast.success("Task added.", { label: "Open", run: () => openTask(saved.id) });
    if (another) { setText(""); setPriority(null); } else useUi.setState({ quickAdd: false });
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(false); }} className="grid gap-4">
      <div className="flex items-center gap-2">
        <label htmlFor="quick-title" className="sr-only">Task</label>
        <input id="quick-title" autoFocus autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="Email the landlord tomorrow 3pm #admin 15m" className="field !min-h-12 !text-base" maxLength={300} />
        {voice.supported && <IconButton label={voice.listening ? "Stop listening" : "Speak the task"} icon={voice.listening ? MicOff : Mic} active={voice.listening} onClick={voice.toggle} className="!size-12" />}
      </div>
      <div className="flex min-h-6 flex-wrap gap-1.5" aria-live="polite">
        {due && <Badge tone="blue" icon={Clock}>Due {relativeDay(due, new Date(), prefs.timezone)} {formatClock(due, prefs.timezone)}</Badge>}
        {parsed.estimate_minutes && <Badge tone="blue" icon={Timer}>{formatMinutes(parsed.estimate_minutes)}</Badge>}
        {parsed.tags.map((t) => <Badge key={t} icon={Hash}>{t}</Badge>)}
        {!due && !parsed.estimate_minutes && !parsed.tags.length && <p className="text-sm text-ink-3">Add a day, a time, a length, #tags or !high as you type.</p>}
      </div>
      <Segmented label="Priority" value={priority ?? parsed.priority ?? "medium"} onChange={setPriority} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label, icon: PRIORITY_META[p].icon }))} className="w-full" />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => void save(true)} disabled={busy}>Add another</Button>
        <Button type="submit" variant="primary" loading={busy}>Add task</Button>
      </div>
    </form>
  );
}
