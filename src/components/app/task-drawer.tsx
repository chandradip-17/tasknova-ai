"use client";

import { CheckCheck, ExternalLink, FileText, Link2, Paperclip, Play, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { BreakdownResponse } from "@/app/api/ai/breakdown/route";
import { browserClient } from "@/client/supabase";
import { toast } from "@/client/toast";
import { openTask, useUi } from "@/client/ui-state";
import { askAi, completeTask, messageOf, run, useData, useNow, usePrefs, useWorkspace } from "@/client/workspace";
import { activeEnergy, isOpen, scoreTask } from "@/core/engine/priority";
import { fromLocalInput, toLocalInput } from "@/core/quick-parse";
import { clip } from "@/core/text";
import { ENERGIES, PRIORITIES, RECURRENCES, type Attachment, type Status, type Task } from "@/core/types";
import { Button, ConfirmButton, Field, IconButton, Modal } from "../ui/primitives";
import { PRIORITY_META, ScoreBreakdown, STATUS_META, useStartFocus } from "./task-bits";

export function TaskDrawer() {
  const id = useUi((s) => s.openTask);
  const task = useData((d) => d.tasks.find((t) => t.id === id));
  return (
    <Modal open={!!task} onClose={() => openTask(null)} title="Task details" sheet>
      {task && <Details key={task.id} task={task} />}
    </Modal>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Details({ task }: { task: Task }) {
  const now = useNow();
  const prefs = usePrefs();
  const startFocus = useStartFocus();
  const { tasks, dependencies, goals, projects } = useDrawerData();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [tagText, setTagText] = useState(task.tags.join(", "));
  const scored = useMemo(() => scoreTask(task, { now, tz: prefs.timezone, tasks, dependencies, energy: activeEnergy(prefs, now) }), [task, now, prefs, tasks, dependencies]);

  const save = (change: Omit<Parameters<typeof run<"updateTask">>[1], "id">) => run("updateTask", { id: task.id, ...change }, { optimistic: { tasks: [{ ...task, ...change } as Task] } });
  const open = isOpen(task);

  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <label htmlFor="task-title" className="sr-only">Title</label>
        <textarea id="task-title" rows={1} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))} onBlur={() => { const t = title.trim(); if (!t) setTitle(task.title); else if (t !== task.title) void save({ title: t }); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} className="w-full resize-none rounded-lg bg-transparent text-xl font-semibold leading-snug [field-sizing:content]" />
        <div className="flex flex-wrap gap-2">
          {open ? (
            <>
              <Button variant="primary" icon={CheckCheck} onClick={() => { void completeTask(task.id); openTask(null); }}>Complete</Button>
              <Button icon={Play} onClick={() => { openTask(null); startFocus(task.id); }}>Focus</Button>
            </>
          ) : (
            <Button icon={RotateCcw} onClick={() => void run("moveTask", { id: task.id, status: "todo" })}>Reopen</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Field label="Status">{(p) => <select {...p} className="field" value={task.status} onChange={(e) => { const status = e.target.value as Status; if (status === "completed") void completeTask(task.id); else void run("moveTask", { id: task.id, status }); }}>{Object.entries(STATUS_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}</select>}</Field>
        <Field label="Priority">{(p) => <select {...p} className="field" value={task.priority} onChange={(e) => void save({ priority: e.target.value as Task["priority"] })}>{PRIORITIES.map((v) => <option key={v} value={v}>{PRIORITY_META[v].label}</option>)}</select>}</Field>
        <Field label="Deadline" className="col-span-2 sm:col-span-1">{(p) => <input {...p} type="datetime-local" className="field" value={toLocalInput(task.due_at, prefs.timezone)} onChange={(e) => void save({ due_at: fromLocalInput(e.target.value, prefs.timezone) })} />}</Field>
        <Field label="Repeats" className="col-span-2 sm:col-span-1">{(p) => <select {...p} className="field" value={task.recurrence} onChange={(e) => void save({ recurrence: e.target.value as Task["recurrence"] })}>{RECURRENCES.map((v) => <option key={v} value={v}>{v === "none" ? "Doesn't repeat" : cap(v)}</option>)}</select>}</Field>
        <Field label="Minutes needed">{(p) => <NumberInput {...p} value={task.estimate_minutes} min={5} max={2400} step={5} onSave={(estimate_minutes) => void save({ estimate_minutes })} />}</Field>
        <Field label="Impact, 1 to 5">{(p) => <NumberInput {...p} value={task.impact} min={1} max={5} step={1} onSave={(impact) => void save({ impact })} />}</Field>
        <Field label="Energy needed">{(p) => <select {...p} className="field" value={task.energy} onChange={(e) => void save({ energy: e.target.value as Task["energy"] })}>{ENERGIES.map((v) => <option key={v} value={v}>{cap(v)}</option>)}</select>}</Field>
        <Field label="Project">{(p) => <select {...p} className="field" value={task.project_id ?? ""} onChange={(e) => void save({ project_id: e.target.value || null })}><option value="">None</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <Field label="Goal" className="col-span-2">{(p) => <select {...p} className="field" value={task.goal_id ?? ""} onChange={(e) => void save({ goal_id: e.target.value || null, milestone_id: null })}><option value="">None</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>}</Field>
        <Field label="Tags" hint="Separate with commas" className="col-span-2">{(p) => <input {...p} className="field" value={tagText} onChange={(e) => setTagText(e.target.value)} onBlur={() => { const tags = [...new Set(tagText.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean))].slice(0, 12); if (tags.join() !== task.tags.join()) void save({ tags }); }} />}</Field>
        <Field label="Notes" className="col-span-2">{(p) => <textarea {...p} rows={3} maxLength={8000} className="field" placeholder="What does done look like?" value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => { if (description !== task.description) void save({ description }); }} />}</Field>
      </div>

      {open && <ScoreBreakdown scored={scored} />}
      <Subtasks task={task} />
      <Dependencies task={task} />
      <Attachments task={task} />

      <div className="border-t border-line pt-4">
        <ConfirmButton variant="ghost" size="sm" icon={Trash2} title="Delete this task?" body={`“${task.title}” and its subtasks, attachments and scheduled blocks will be removed. This can't be undone.`} confirm="Delete task" onConfirm={async () => { openTask(null); await run("deleteTask", { id: task.id }); }}>Delete task</ConfirmButton>
      </div>
    </div>
  );
}

function useDrawerData() {
  return { tasks: useData((d) => d.tasks), dependencies: useData((d) => d.task_dependencies), goals: useData((d) => d.goals), projects: useData((d) => d.projects) };
}

function NumberInput({ value, min, max, step, onSave, ...rest }: { value: number; min: number; max: number; step: number; onSave: (n: number) => void; id: string }) {
  const [draft, setDraft] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setDraft(String(value)); }
  return (
    <input {...rest} type="number" inputMode="numeric" className="field num" min={min} max={max} step={step} value={draft} onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { const n = Math.round(Math.min(max, Math.max(min, Number(draft) || value))); setDraft(String(n)); if (n !== value) onSave(n); }} />
  );
}

function Subtasks({ task }: { task: Task }) {
  const all = useData((d) => d.subtasks);
  const items = useMemo(() => all.filter((s) => s.task_id === task.id).sort((a, b) => a.position - b.position), [all, task.id]);
  const [text, setText] = useState("");
  const [suggested, setSuggested] = useState<BreakdownResponse | null>(null);
  const [busy, setBusy] = useState(false);

  async function suggest() {
    setBusy(true);
    try {
      setSuggested(await askAi<BreakdownResponse>("breakdown", { task_id: task.id }));
    } catch (e) {
      toast.error(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Subtasks {items.length > 0 && <span className="num font-normal text-ink-3">{items.filter((s) => s.done).length} of {items.length}</span>}</h3>
        <Button size="sm" variant="nova" icon={Sparkles} loading={busy} onClick={suggest}>Break it down</Button>
      </div>
      {suggested && (
        <div className="mb-3 rounded-xl border border-line bg-violet-soft p-3">
          <p className="mb-2 text-sm text-ink-2">{suggested.source === "claude" ? "NOVA suggests these steps:" : "Suggested steps, from a built-in template:"}</p>
          <ol className="grid list-decimal gap-1 pl-5 text-sm">{suggested.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="primary" onClick={async () => { await run("addSubtasks", { task_id: task.id, titles: suggested.steps }); setSuggested(null); }}>Add steps</Button>
            <Button size="sm" variant="ghost" onClick={() => setSuggested(null)}>Dismiss</Button>
          </div>
        </div>
      )}
      <ul className="grid">
        {items.map((s) => (
          <li key={s.id} className="group flex items-center gap-2 rounded-lg px-1 hover:bg-hover">
            <label className="flex min-h-9 min-w-0 flex-1 items-center gap-3 wrap-anywhere">
              <input type="checkbox" className="size-4 accent-[var(--violet)]" checked={s.done} onChange={() => void run("updateSubtask", { id: s.id, done: !s.done }, { optimistic: { subtasks: [{ ...s, done: !s.done }] } })} />
              <span className={s.done ? "text-ink-3 line-through" : ""}>{s.title}</span>
            </label>
            <IconButton label={`Remove ${s.title}`} icon={X} className="!size-7 opacity-60 hover:opacity-100" onClick={() => void run("deleteSubtask", { id: s.id })} />
          </li>
        ))}
      </ul>
      <form className="mt-1 flex gap-2" onSubmit={async (e) => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(""); await run("addSubtasks", { task_id: task.id, titles: [t] }); }}>
        <input aria-label="New subtask" className="field" placeholder="Add a step" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
        <IconButton label="Add subtask" icon={Plus} type="submit" className="!size-10" />
      </form>
    </section>
  );
}

function Dependencies({ task }: { task: Task }) {
  const edges = useData((d) => d.task_dependencies);
  const tasks = useData((d) => d.tasks);
  const mine = edges.filter((e) => e.task_id === task.id);
  const taken = new Set([task.id, ...mine.map((e) => e.depends_on_id)]);
  const options = tasks.filter((t) => isOpen(t) && !taken.has(t.id));
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">Waits for</h3>
      <ul className="grid gap-1">
        {mine.map((e) => {
          const on = tasks.find((t) => t.id === e.depends_on_id);
          return on && (
            <li key={e.id} className="flex items-center gap-2 rounded-lg bg-sunken pl-3">
              <button type="button" className="min-w-0 flex-1 truncate py-2 text-left text-sm hover:underline" onClick={() => openTask(on.id)}>{on.title}</button>
              <span className="text-xs text-ink-3">{STATUS_META[on.status].label}</span>
              <IconButton label={`Stop waiting for ${on.title}`} icon={X} className="!size-8" onClick={() => void run("removeDependency", { id: e.id })} />
            </li>
          );
        })}
      </ul>
      <select aria-label="Add a task this one waits for" className="field mt-2" value="" onChange={(e) => e.target.value && void run("addDependency", { task_id: task.id, depends_on_id: e.target.value })}>
        <option value="">Choose a task that must finish first</option>
        {options.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
    </section>
  );
}

const DEMO_FILE_LIMIT = 300_000;
const FILE_LIMIT = 10_485_760;

function Attachments({ task }: { task: Task }) {
  const all = useData((d) => d.attachments);
  const items = all.filter((a) => a.task_id === task.id);
  const mode = useWorkspace((s) => s.mode);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function upload(f: File) {
    const limit = mode === "demo" ? DEMO_FILE_LIMIT : FILE_LIMIT;
    if (f.size > limit) return toast.error(mode === "demo" ? "The demo keeps files in your browser, so they're limited to 300 KB." : "Files can be up to 10 MB.");
    setBusy(true);
    try {
      let storage_path: string;
      if (mode === "demo") storage_path = await new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => fail(r.error); r.readAsDataURL(f); });
      else {
        storage_path = `${task.user_id}/${task.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]+/g, "_").slice(-80)}`;
        const { error } = await browserClient().storage.from("attachments").upload(storage_path, f, { contentType: f.type || "application/octet-stream" });
        if (error) throw error;
      }
      await run("addAttachment", { kind: "file", task_id: task.id, name: clip(f.name, 200), storage_path, mime_type: f.type, size_bytes: f.size });
    } catch {
      toast.error("The upload didn't finish. Try again.");
    }
    setBusy(false);
  }

  async function openFile(a: Attachment) {
    if (a.storage_path?.startsWith("data:")) {
      const link = document.createElement("a");
      link.href = a.storage_path;
      link.download = a.name;
      return link.click();
    }
    const { data, error } = await browserClient().storage.from("attachments").createSignedUrl(a.storage_path!, 60, { download: a.name });
    if (error) return toast.error("That file couldn't be opened.");
    window.location.assign(data.signedUrl);
  }

  async function remove(a: Attachment) {
    if (mode === "account" && a.storage_path) await browserClient().storage.from("attachments").remove([a.storage_path]);
    await run("deleteAttachment", { id: a.id });
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">Attachments</h3>
      <ul className="grid gap-1">
        {items.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-lg bg-sunken pl-3">
            {a.kind === "link" ? <Link2 className="size-4 text-ink-3" aria-hidden /> : <FileText className="size-4 text-ink-3" aria-hidden />}
            {a.kind === "link" ? (
              <a href={a.url!} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 py-2 text-sm hover:underline"><span className="truncate">{a.name}</span><ExternalLink className="size-3.5 shrink-0 text-ink-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>
            ) : (
              <button type="button" className="min-w-0 flex-1 truncate py-2 text-left text-sm hover:underline" onClick={() => void openFile(a)}>{a.name}</button>
            )}
            <IconButton label={`Remove ${a.name}`} icon={X} className="!size-8" onClick={() => void remove(a)} />
          </li>
        ))}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!url.trim()) return; const full = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`; if (await run("addAttachment", { kind: "link", task_id: task.id, url: full }) !== undefined) setUrl(""); }}>
        <input aria-label="Link address" className="field" placeholder="Paste a link" value={url} onChange={(e) => setUrl(e.target.value)} />
        <IconButton label="Add link" icon={Plus} type="submit" className="!size-10" />
        <Button icon={Paperclip} loading={busy} onClick={() => file.current?.click()}>File</Button>
        <input ref={file} type="file" hidden aria-hidden tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      </form>
    </section>
  );
}
