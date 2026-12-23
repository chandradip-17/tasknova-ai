"use client";

import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import clsx from "clsx";
import { Columns3, GripVertical, LayoutList, ListFilter, ListPlus, Plus, Search, SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { openQuickAdd, openTask } from "@/client/ui-state";
import { completeTask, run, useData, useNow, usePrefs, useRanked } from "@/client/workspace";
import type { Scored } from "@/core/engine/priority";
import { addDays, dayKey, weekStart } from "@/core/time";
import { PRIORITIES, type Status, type Task } from "@/core/types";
import { Button, EmptyState, IconButton, PageHeader, Segmented } from "../../ui/primitives";
import { DueLabel, PriorityMark, PRIORITY_META, STATUS_META, TaskRow } from "../task-bits";

type View = "list" | "board";
type Sort = "score" | "due" | "priority" | "created" | "title";
type Show = "open" | "completed" | "archived" | "all";

export function TasksPage() {
  const now = useNow();
  const params = useSearchParams();
  const { timezone } = usePrefs();
  const tasks = useData((d) => d.tasks);
  const goals = useData((d) => d.goals);
  const projects = useData((d) => d.projects);
  const ranked = useRanked(now);
  const scores = useMemo(() => new Map(ranked.map((s) => [s.task.id, s])), [ranked]);

  const [view, setView] = useState<View>("list");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(false);
  const [show, setShow] = useState<Show>("open");
  const [priority, setPriority] = useState("");
  const [tag, setTag] = useState("");
  const [scope, setScope] = useState("");
  const [sort, setSort] = useState<Sort>("score");
  const linked = params.get("task");
  useEffect(() => { if (linked) openTask(linked); }, [linked]);

  const tags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags))].sort(), [tasks]);
  const matching = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return tasks.filter((t) =>
      (!priority || t.priority === priority) && (!tag || t.tags.includes(tag)) && (!scope || t.goal_id === scope || t.project_id === scope) &&
      words.every((w) => `${t.title} ${t.description} ${t.tags.map((x) => `#${x}`).join(" ")}`.toLowerCase().includes(w)));
  }, [tasks, query, priority, tag, scope]);

  const listed = useMemo(() => {
    const visible = matching.filter((t) => show === "all" || (show === "open" ? t.status !== "completed" && t.status !== "archived" : t.status === show));
    const order: Record<Sort, (a: Task, b: Task) => number> = {
      score: (a, b) => (scores.get(b.id)?.score ?? -1) - (scores.get(a.id)?.score ?? -1) || (b.completed_at ?? "").localeCompare(a.completed_at ?? ""),
      due: (a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9"),
      priority: (a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority),
      created: (a, b) => b.created_at.localeCompare(a.created_at),
      title: (a, b) => a.title.localeCompare(b.title),
    };
    return [...visible].sort(order[sort]);
  }, [matching, show, sort, scores]);

  const active = [priority, tag, scope].filter(Boolean).length;
  const clear = () => { setPriority(""); setTag(""); setScope(""); setQuery(""); };

  return (
    <>
      <PageHeader
        title="Tasks" description={view === "list" ? "Sorted by a priority score you can open and check." : "Drag cards into the order you want. Each shows its priority score."}
        actions={<><Segmented label="View" value={view} onChange={setView} options={[{ value: "list", label: "List", icon: LayoutList }, { value: "board", label: "Board", icon: Columns3 }]} /><Button variant="primary" icon={Plus} onClick={() => openQuickAdd()}>New task</Button></>}
      />
      <div className="mb-4 grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input type="search" aria-label="Search tasks" placeholder="Search titles, notes and #tags" className="field !pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Button icon={ListFilter} aria-expanded={filters} onClick={() => setFilters(!filters)}>Filter{active ? ` (${active})` : ""}</Button>
          {view === "list" && (
            <select aria-label="Sort by" className="field !w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="score">Priority score</option><option value="due">Deadline</option><option value="priority">Your priority</option><option value="created">Newest</option><option value="title">Title</option>
            </select>
          )}
        </div>
        {filters && (
          <div className="rise grid gap-2 sm:grid-cols-3">
            <select aria-label="Filter by priority" className="field" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}</select>
            <select aria-label="Filter by tag" className="field" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">Any tag</option>{tags.map((t) => <option key={t} value={t}>#{t}</option>)}</select>
            <select aria-label="Filter by goal or project" className="field" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">Any goal or project</option>
              <optgroup label="Goals">{goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</optgroup>
              <optgroup label="Projects">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
            </select>
          </div>
        )}
        {view === "list" && <Segmented label="Show" value={show} onChange={setShow} className="justify-self-start" options={[{ value: "open", label: "Open" }, { value: "completed", label: "Completed" }, { value: "archived", label: "Archived" }, { value: "all", label: "All" }]} />}
      </div>

      {view === "board" ? <Board tasks={matching} scores={scores} now={now} /> : listed.length === 0 ? (
        <div className="card">
          {query || active ? <EmptyState icon={SearchX} title="No tasks match" action={<Button onClick={clear}>Clear search and filters</Button>}>Try fewer words or a different filter.</EmptyState>
            : <EmptyState icon={ListPlus} title={show === "open" ? "Nothing open" : "Nothing here yet"} action={<Button variant="primary" icon={Plus} onClick={() => openQuickAdd()}>Add a task</Button>}>{show === "open" ? "Add a task, or turn a goal into a whole plan." : "Tasks will appear here as you work."}</EmptyState>}
        </div>
      ) : sort === "due" && show === "open" ? <Grouped tasks={listed} scores={scores} now={now} tz={timezone} /> : (
        <div className="card p-2">{listed.map((t) => <TaskRow key={t.id} task={t} scored={scores.get(t.id)} now={now} />)}</div>
      )}
    </>
  );
}

function Grouped({ tasks, scores, now, tz }: { tasks: Task[]; scores: Map<string, Scored>; now: Date; tz: string }) {
  const today = dayKey(now, tz);
  const weekEnd = addDays(weekStart(today), 6);
  const groups: Record<string, Task[]> = { Overdue: [], Today: [], Tomorrow: [], "This week": [], Later: [], "No deadline": [] };
  for (const t of tasks) {
    const d = t.due_at && dayKey(t.due_at, tz);
    const key = !d ? "No deadline" : Date.parse(t.due_at!) < now.getTime() ? "Overdue" : d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : d <= weekEnd ? "This week" : "Later";
    groups[key]!.push(t);
  }
  return <div className="grid gap-5">{Object.entries(groups).filter(([, g]) => g.length).map(([label, g]) => (
    <section key={label}><h2 className="mb-2 px-1 text-sm font-semibold">{label} <span className="num font-normal text-ink-3">{g.length}</span></h2><div className="card p-2">{g.map((t) => <TaskRow key={t.id} task={t} scored={scores.get(t.id)} now={now} />)}</div></section>
  ))}</div>;
}

// ── Board ────────────────────────────────────────────────────────────────────

const COLUMNS: Status[] = ["backlog", "todo", "in_progress", "completed", "archived"];

function Board({ tasks, scores, now }: { tasks: Task[]; scores: Map<string, Scored>; now: Date }) {
  const [dragging, setDragging] = useState<Task | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(KeyboardSensor));
  const columns = useMemo(() => Object.fromEntries(COLUMNS.map((s) => [s, tasks.filter((t) => t.status === s).sort((a, b) => (s === "completed" ? (b.completed_at ?? "").localeCompare(a.completed_at ?? "") : a.position - b.position))])) as Record<Status, Task[]>, [tasks]);

  function drop({ active, over }: DragEndEvent) {
    setDragging(null);
    const task = tasks.find((t) => t.id === active.id);
    if (!task || !over || over.id === task.id) return;
    const target = tasks.find((t) => t.id === over.id);
    const status = (target?.status ?? over.id) as Status;
    const column = columns[status].filter((t) => t.id !== task.id);
    const at = target ? column.findIndex((t) => t.id === target.id) : column.length;
    const before = column[at - 1]?.position;
    const after = column[at]?.position;
    const position = before === undefined ? (after ?? now.getTime()) - 1000 : after === undefined ? before + 1000 : (before + after) / 2;
    if (status === "completed" && task.status !== "completed") return void completeTask(task.id);
    void run("moveTask", { id: task.id, status, position }, { optimistic: { tasks: [{ ...task, status, position, completed_at: status === "completed" || status === "archived" ? task.completed_at : null }] } });
  }

  return (
    <DndContext
      id="board" sensors={sensors} onDragStart={(e) => setDragging(tasks.find((t) => t.id === e.active.id) ?? null)} onDragCancel={() => setDragging(null)} onDragEnd={drop}
      accessibility={{ screenReaderInstructions: { draggable: "Press space to pick up a task, the arrow keys to move it, and space again to drop it. Escape cancels." } }}
    >
      <div className="scroll-thin -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-10 lg:scroll-px-10 lg:px-10">
        {COLUMNS.map((s) => <Column key={s} status={s} tasks={columns[s]} scores={scores} now={now} />)}
      </div>
      <DragOverlay>{dragging && <div className="card rotate-1 p-3 font-medium shadow-pop">{dragging.title}</div>}</DragOverlay>
    </DndContext>
  );
}

const PAGE = 30;

function Column({ status, tasks, scores, now }: { status: Status; tasks: Task[]; scores: Map<string, Scored>; now: Date }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [limit, setLimit] = useState(PAGE);
  const { icon: Icon, label, color } = STATUS_META[status];
  return (
    <section ref={setNodeRef} aria-label={label} className={clsx("flex w-[17.5rem] shrink-0 snap-start flex-col rounded-2xl border p-2 transition-colors", isOver ? "border-violet bg-violet-soft" : "border-line bg-sunken")}>
      <h2 className="flex items-center gap-2 px-2 pb-2 pt-1 text-sm font-semibold"><Icon className={clsx("size-4", color)} aria-hidden />{label}<span className="num font-normal text-ink-3">{tasks.length}</span></h2>
      <ul className="grid min-h-24 content-start gap-2">
        {tasks.slice(0, limit).map((t) => <BoardCard key={t.id} task={t} scored={scores.get(t.id)} now={now} />)}
        {tasks.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-3">Drop tasks here</li>}
      </ul>
      {tasks.length > limit && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, tasks.length - limit)} more</Button>}
    </section>
  );
}

function BoardCard({ task, scored, now }: { task: Task; scored?: Scored; now: Date }) {
  const drag = useDraggable({ id: task.id });
  const drop = useDroppable({ id: task.id });
  return (
    <li ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el); }} className={clsx("rounded-xl border bg-raised p-3 transition-[opacity,border-color]", drag.isDragging && "opacity-40", drop.isOver ? "border-violet" : "border-line")}>
      <div className="flex items-start gap-1">
        <button type="button" className={clsx("min-w-0 flex-1 text-left text-sm font-medium leading-snug wrap-anywhere hover:underline", task.completed_at && "text-ink-3")} onClick={() => openTask(task.id)}>{task.title}</button>
        <IconButton label={`Move ${task.title}`} icon={GripVertical} className="-mr-2 -mt-1.5 !size-8 cursor-grab touch-none" {...drag.attributes} {...drag.listeners} />
      </div>
      <div className="mt-2 flex items-center gap-3 text-xs text-ink-3"><PriorityMark priority={task.priority} /><DueLabel task={task} now={now} />{scored && <span className="num ml-auto font-semibold text-violet-ink" title={scored.reason}>{scored.score}<span className="sr-only"> priority score</span></span>}</div>
    </li>
  );
}
