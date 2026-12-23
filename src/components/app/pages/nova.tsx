"use client";

import clsx from "clsx";
import { ArrowUp, CalendarPlus, Check, Clock, ExternalLink, ListPlus, ListTree, Mic, MicOff, Play, Plus, SignalHigh, Trash2, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatResponse } from "@/app/api/ai/chat/route";
import { toast } from "@/client/toast";
import { useVoice } from "@/client/voice";
import { announceUnlocks, askAi, messageOf, run, useData, usePrefs, useWorkspace } from "@/client/workspace";
import { NovaActionSchema, type NovaAction } from "@/core/nova";
import { dayKey, formatClock, formatDay, formatMinutes } from "@/core/time";
import type { Message } from "@/core/types";
import { NovaStar } from "../../ui/brand";
import { Button, IconButton } from "../../ui/primitives";
import { Markdown } from "../markdown";

const STARTERS = ["What should I work on next?", "I have three hours. What fits?", "Help me break down my hardest task", "I'm stuck and can't get started", "Do I have any scheduling conflicts?", "How am I doing this week?"];

export function NovaPage() {
  const conversations = useData((d) => d.ai_conversations);
  const allMessages = useData((d) => d.ai_messages);
  const sorted = useMemo(() => [...conversations].sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [conversations]);
  const [current, setCurrent] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const voice = useVoice(useCallback((t: string) => setText(t), []));
  const messages = useMemo(() => allMessages.filter((m) => m.conversation_id === current).sort((a, b) => a.created_at.localeCompare(b.created_at)), [allMessages, current]);

  useEffect(() => { if (messages.length || waiting) end.current?.scrollIntoView({ block: "end" }); }, [messages.length, waiting]);

  async function send(message: string) {
    const content = message.trim();
    if (!content || waiting) return;
    setText("");
    setWaiting(content);
    try {
      const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
      const answer = await askAi<ChatResponse>("chat", { message: content, history });
      const saved = await run("saveExchange", { conversation_id: current, user: content, assistant: answer.reply, actions: answer.actions, source: answer.source });
      if (saved) setCurrent(saved.conversation_id);
    } catch (e) {
      setText(content); // give the words back so nothing has to be retyped
      toast.error(messageOf(e));
    }
    setWaiting(null);
    input.current?.focus();
  }

  const empty = !messages.length && !waiting;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="flex min-h-[calc(100dvh-12rem)] flex-col md:min-h-[calc(100dvh-8rem)]">
        {empty ? (
          <div className="my-auto max-w-2xl py-8">
            <NovaStar className="mb-5 size-12 text-violet" />
            <h1 className="text-3xl font-semibold sm:text-4xl">Ask NOVA</h1>
            <p className="mt-2 max-w-[52ch] text-lg text-ink-2">It knows your tasks, deadlines and calendar. It suggests, and you press the button.</p>
            <ul className="mt-7 grid gap-2 sm:grid-cols-2">{STARTERS.map((s) => <li key={s}><button type="button" onClick={() => void send(s)} className="h-full w-full rounded-xl border border-line bg-raised px-4 py-3 text-left font-medium transition-colors hover:border-violet">{s}</button></li>)}</ul>
          </div>
        ) : (
          <div className="flex-1" role="log" aria-label="Conversation with NOVA">
            <h1 className="sr-only">NOVA</h1>
            <ol className="grid gap-6 pb-6">
              {messages.map((m) => <Bubble key={m.id} message={m} />)}
              {waiting && <><li className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-violet-soft px-4 py-2.5">{waiting}</li><li className="flex items-center gap-3 text-ink-3" role="status"><NovaStar className="size-6 animate-pulse text-violet" />Looking at your workspace…</li></>}
            </ol>
            <div ref={end} className="scroll-mb-40" />
          </div>
        )}
        <form className="sticky bottom-20 rounded-2xl border border-line-strong bg-raised p-2 shadow-card focus-within:border-violet md:bottom-4" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <label htmlFor="nova-input" className="sr-only">Message NOVA</label>
          <div className="flex items-end gap-1">
            <textarea id="nova-input" ref={input} rows={1} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about your work" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-base outline-none [field-sizing:content]" />
            {voice.supported && <IconButton label={voice.listening ? "Stop listening" : "Speak"} icon={voice.listening ? MicOff : Mic} active={voice.listening} onClick={voice.toggle} className="!size-10" />}
            <button type="submit" aria-label="Send" disabled={!text.trim() || !!waiting} className="grid size-10 place-items-center rounded-xl bg-primary text-on-primary transition-opacity disabled:opacity-40"><ArrowUp className="size-5" aria-hidden /></button>
          </div>
        </form>
      </div>
      <aside className="max-lg:order-first" aria-label="Conversations">
        <Button icon={Plus} className="w-full max-lg:w-auto" onClick={() => { setCurrent(null); input.current?.focus(); }}>New conversation</Button>
        {sorted.length > 0 && (
          <ul className="mt-3 grid gap-0.5 max-lg:hidden">
            {sorted.map((c) => (
              <li key={c.id} className={clsx("group flex items-center rounded-lg", c.id === current ? "bg-violet-soft" : "hover:bg-hover")}>
                <button type="button" aria-current={c.id === current} onClick={() => setCurrent(c.id)} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm">{c.title}</button>
                <IconButton label={`Delete “${c.title}”`} icon={Trash2} className="!size-8 opacity-0 focus-visible:opacity-100 group-hover:opacity-100" onClick={() => { if (c.id === current) setCurrent(null); void run("deleteConversation", { id: c.id }); }} />
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

function Bubble({ message }: { message: Message }) {
  if (message.role === "user") return <li className="ml-auto max-w-[85%] whitespace-pre-wrap wrap-anywhere rounded-2xl rounded-br-md bg-violet-soft px-4 py-2.5">{message.content}</li>;
  const actions = message.actions.flatMap((a) => { const p = NovaActionSchema.safeParse(a); return p.success ? [p.data] : []; });
  return (
    <li className="flex gap-3">
      <NovaStar className="mt-0.5 size-6 text-violet" />
      <div className="min-w-0 flex-1">
        <div className="prose-nova max-w-[68ch] wrap-anywhere"><Markdown text={message.content} /></div>
        {actions.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{actions.map((a, i) => <ActionButton key={i} action={a} />)}</div>}
        {message.source === "engine" && <p className="mt-2 text-[0.8125rem] text-ink-3">Answered by the built-in engine, without an AI model.</p>}
      </div>
    </li>
  );
}

/** Each suggestion runs only when pressed, through the same validated operations as the rest of the app. */
function ActionButton({ action }: { action: NovaAction }) {
  const router = useRouter();
  const { timezone } = usePrefs();
  const tasks = useData((d) => d.tasks);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const task = "task_id" in action ? tasks.find((t) => t.id === action.task_id) : undefined;
  if ("task_id" in action && !task) return null;

  const meta: { icon: LucideIcon; label: string } =
    action.type === "create_task" ? { icon: ListPlus, label: `Create “${action.title}”` }
    : action.type === "reschedule_task" ? { icon: Clock, label: `Set deadline to ${formatDay(dayKey(action.due_at, timezone))}, ${formatClock(action.due_at, timezone)}` }
    : action.type === "set_priority" ? { icon: SignalHigh, label: `Make “${task!.title}” ${action.priority}` }
    : action.type === "add_subtasks" ? { icon: ListTree, label: `Add ${action.titles.length} subtasks` }
    : action.type === "plan_day" ? { icon: CalendarPlus, label: action.minutes ? `Schedule ${formatMinutes(action.minutes)} today` : "Schedule my day" }
    : action.type === "start_focus" ? { icon: Play, label: "Start a focus session" }
    : { icon: ExternalLink, label: { "/app/planner": "Open the planner", "/app/tasks": "Open tasks", "/app/goals/new": "Plan a goal", "/app/analytics": "Open insights", "/app/review": "Open the weekly review", "/app/focus": "Open focus" }[action.href] };

  async function perform() {
    if (action.type === "start_focus") return router.push(`/app/focus?task=${action.task_id}`);
    if (action.type === "open") return router.push(action.href);
    setState("busy");
    let ok: unknown;
    if (action.type === "create_task") ok = await run("createTask", { title: action.title, priority: action.priority, estimate_minutes: action.estimate_minutes, due_at: action.due_at });
    else if (action.type === "reschedule_task") ok = await run("updateTask", { id: action.task_id, due_at: action.due_at });
    else if (action.type === "set_priority") ok = await run("updateTask", { id: action.task_id, priority: action.priority });
    else if (action.type === "add_subtasks") ok = await run("addSubtasks", { task_id: action.task_id, titles: action.titles });
    else {
      const saved = await run("planDay", { day: dayKey(new Date(), useWorkspace.getState().data.user_preferences[0]!.timezone), minutes: action.minutes });
      if (saved) { toast.success(`${formatMinutes(saved.scheduled)} scheduled for today.`, { label: "View", run: () => router.push("/app/planner") }); announceUnlocks(saved.unlocked); }
      ok = saved;
    }
    setState(ok === undefined ? "idle" : "done");
  }
  return <Button size="sm" variant={state === "done" ? "ghost" : "nova"} icon={state === "done" ? Check : meta.icon} loading={state === "busy"} disabled={state === "done"} onClick={() => void perform()} className="!h-auto min-h-8 max-w-full !whitespace-normal py-1.5 text-left">{meta.label}</Button>;
}
