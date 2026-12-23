"use client";

import clsx from "clsx";
import { BatteryFull, BatteryLow, BatteryMedium, Bell, LogOut, Menu, Plus, RefreshCw, RotateCcw, Search, Settings, Sparkles, Timer, User, WifiOff } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useFocus, useFocusEngine, useTick } from "@/client/focus";
import { browserClient } from "@/client/supabase";
import { openQuickAdd, useUi } from "@/client/ui-state";
import { loadWorkspace, resetDemo, run, useData, useNow, usePrefs, useProfile, useWorkspace, type Mode } from "@/client/workspace";
import { formatCountdown, remainingMs } from "@/core/focus-timer";
import { levelFor, totalXp } from "@/core/engine/gamification";
import { activeEnergy } from "@/core/engine/priority";
import type { Energy } from "@/core/types";
import { Wordmark } from "../ui/brand";
import { Button, EmptyState, IconButton, Modal, Popover, Progress, Skeleton } from "../ui/primitives";
import { DemoGuide } from "./demo-guide";
import { isActive, NAV } from "./nav";

// Loaded on demand: none of these are needed for first paint.
const TaskDrawer = dynamic(() => import("./task-drawer").then((m) => m.TaskDrawer), { ssr: false });
const QuickAdd = dynamic(() => import("./quick-add").then((m) => m.QuickAdd), { ssr: false });
const Palette = dynamic(() => import("./palette").then((m) => m.Palette), { ssr: false });

export function Shell({ mode, children }: { mode: Mode; children: ReactNode }) {
  const status = useWorkspace((s) => s.status);
  const error = useWorkspace((s) => s.error);
  const router = useRouter();
  const pathname = usePathname();
  const onboarded = useWorkspace((s) => s.status !== "ready" || !!s.data.user_preferences[0]?.onboarded_at);

  useEffect(() => { void loadWorkspace(mode); }, [mode]);
  useEffect(() => { if (!onboarded) router.replace("/onboarding"); }, [onboarded, router]);
  useLiveSync(mode, status === "ready");
  useShortcuts();
  useFocusEngine();

  return (
    <div className="mx-auto flex min-h-dvh max-w-[100rem]">
      <Sidebar pathname={pathname} ready={status === "ready"} mode={mode} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar ready={status === "ready"} mode={mode} />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 sm:px-6 md:pb-12 lg:px-10">
          {status === "error" ? (
            <EmptyState icon={WifiOff} title="We couldn't load your workspace" action={<Button variant="primary" icon={RefreshCw} onClick={() => void loadWorkspace(mode)}>Try again</Button>}>{error}</EmptyState>
          ) : status !== "ready" || !onboarded ? <PageSkeleton /> : <>{mode === "demo" && <DemoGuide />}{children}</>}
        </main>
      </div>
      <BottomNav pathname={pathname} />
      {status === "ready" && <><TaskDrawer /><QuickAdd /><Palette /></>}
    </div>
  );
}

function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading your workspace">
      <Skeleton className="mb-2 h-8 w-56" />
      <Skeleton className="mb-8 h-5 w-80 max-w-full" />
      <Skeleton className="mb-5 h-40 w-full !rounded-2xl" />
      <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-72 !rounded-2xl lg:col-span-2" /><Skeleton className="h-72 !rounded-2xl" /></div>
    </div>
  );
}

/** Notifications on arrival and every ten minutes; for accounts, changes from other devices as they happen. */
function useLiveSync(mode: Mode, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const sync = () => void run("syncNotifications", {}, { silent: true });
    sync();
    const timer = setInterval(sync, 10 * 60_000);
    return () => clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready || mode !== "account") return;
    const client = browserClient();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => void loadWorkspace("account", { quiet: true }), 1500); };
    const channel = client.channel("workspace");
    void client.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      const filter = `user_id=eq.${data.user.id}`;
      for (const table of ["tasks", "notifications"]) channel.on("postgres_changes", { event: "*", schema: "public", table, filter }, (change) => {
        const row = change.new as { id?: string; updated_at?: string; read_at?: string | null };
        // Our own saves echo back; refetch only when the row differs from what we already hold.
        const mine = (useWorkspace.getState().data[table as "tasks"] as { id: string; updated_at?: string }[]).find((r) => r.id === row.id);
        if (mine && row.updated_at && Date.parse(mine.updated_at ?? "") === Math.floor(Date.parse(row.updated_at))) return;
        refresh();
      });
      // Changes made before listening starts, or while a sleeping device was cut off, are never replayed: fetch them.
      channel.on("system", {}, (message: { status?: string }) => { if (message.status === "ok") refresh(); });
      channel.subscribe();
    });
    const back = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", back); void client.removeChannel(channel); };
  }, [ready, mode]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return useUi.setState((s) => ({ palette: !s.palette })); }
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || target.closest("input, textarea, select, [contenteditable], dialog")) return;
      if (e.key.toLowerCase() === "n") { e.preventDefault(); openQuickAdd(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Workspace" className="grid gap-5">
      {NAV.map(({ group, items }) => (
        <div key={group}>
          <p className="mb-1 px-3 text-[0.8125rem] text-ink-3">{group}</p>
          <ul className="grid gap-0.5">
            {items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={clsx("flex h-9 items-center gap-3 rounded-lg px-3 font-medium transition-colors", active ? "bg-violet-soft text-violet-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}>
                    <Icon className="size-[1.125rem]" aria-hidden />{label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Sidebar({ pathname, ready, mode }: { pathname: string; ready: boolean; mode: Mode }) {
  return (
    <aside className="scroll-thin sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line px-3 py-5 md:flex">
      <Link href={mode === "demo" ? "/" : "/app"} className="px-3" aria-label="TASKNOVA"><Wordmark /></Link>
      <Button variant="primary" icon={Plus} onClick={() => openQuickAdd()} disabled={!ready} aria-keyshortcuts="n" className="mx-1">New task</Button>
      <NavLinks pathname={pathname} />
      <div className="mt-auto">{ready && <LevelCard />}</div>
    </aside>
  );
}

function LevelCard() {
  const logs = useData((d) => d.productivity_logs);
  const level = useMemo(() => levelFor(totalXp(logs)), [logs]);
  return (
    <Link href="/app/progress" className="block rounded-xl border border-line p-3 transition-colors hover:bg-hover">
      <div className="mb-2 flex items-baseline justify-between"><span className="text-sm font-medium">{level.title}</span><span className="num text-xs text-ink-3">Level {level.level}</span></div>
      <Progress value={level.percent} label={`Level ${level.level} progress`} className="!h-1.5" />
      <p className="num mt-2 text-xs text-ink-3">{level.next - level.xp} XP to the next level</p>
    </Link>
  );
}

function TopBar({ ready, mode }: { ready: boolean; mode: Mode }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 bg-bg/90 px-4 backdrop-blur-md sm:px-6 lg:px-10">
      <Link href="/app" className="md:hidden" aria-label="TASKNOVA, today"><Wordmark className="[&>svg]:size-6" /></Link>
      <button type="button" onClick={() => useUi.setState({ palette: true })} disabled={!ready} className="hidden h-9 w-full max-w-xs items-center gap-2 rounded-lg border border-line bg-raised px-3 text-sm text-ink-3 transition-colors hover:border-line-strong md:flex">
        <Search className="size-4" aria-hidden />Search or jump to
        <kbd className="ml-auto rounded border border-line px-1.5 font-sans text-xs">Ctrl K</kbd>
      </button>
      <div className="ml-auto flex items-center gap-1">
        <IconButton label="Search" icon={Search} className="md:hidden" onClick={() => useUi.setState({ palette: true })} />
        {ready && <><FocusPill /><EnergyPicker /><Notifications /><UserMenu mode={mode} /></>}
      </div>
    </header>
  );
}

/** Keeps a running session in view on every other page. */
function FocusPill() {
  const timer = useFocus((s) => s.timer);
  const pathname = usePathname();
  const now = useTick(!!timer && timer.running_since !== null);
  if (!timer || pathname.startsWith("/app/focus")) return null;
  return (
    <Link href="/app/focus" className={clsx("inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold", timer.phase === "break" ? "bg-blue-soft text-blue-ink" : "bg-violet-soft text-violet-ink")}>
      <Timer className="size-4" aria-hidden /><span className="sr-only">{timer.phase === "break" ? "Break" : "Focus session"}, time left</span><span className="num">{formatCountdown(remainingMs(timer, now))}</span>
    </Link>
  );
}

const ENERGY = { low: { icon: BatteryLow, label: "Low", hint: "Simple admin and small wins" }, medium: { icon: BatteryMedium, label: "Medium", hint: "Research, writing, meetings" }, high: { icon: BatteryFull, label: "High", hint: "Your hardest thinking" } };

export function EnergyPicker() {
  const prefs = usePrefs();
  const now = useNow();
  const energy = activeEnergy(prefs, now);
  const Icon = energy ? ENERGY[energy].icon : BatteryMedium;
  const set = (value: Energy | null) => run("setEnergy", { energy: value }, { optimistic: { user_preferences: [{ ...prefs, current_energy: value, energy_set_at: new Date().toISOString() }] } });
  return (
    <Popover className="w-64 p-2 max-sm:!right-[-5rem]" trigger={(p) => (
      <button type="button" {...p} className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink">
        <Icon className={clsx("size-5", energy && "text-blue-ink")} aria-hidden /><span className="max-sm:sr-only">{energy ? `${ENERGY[energy].label} energy` : "Set energy"}</span>
      </button>
    )}>
      {(close) => (
        <div role="radiogroup" aria-label="How much energy do you have?">
          <p className="px-3 pb-1 pt-2 text-sm text-ink-2">How much energy do you have?</p>
          {(Object.keys(ENERGY) as Energy[]).reverse().map((k) => {
            const { icon: I, label, hint } = ENERGY[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={energy === k} onClick={() => { void set(k); close(); }} className={clsx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-hover", energy === k && "bg-blue-soft")}>
                <I className="size-5 text-blue-ink" aria-hidden /><span><span className="block font-medium">{label}</span><span className="block text-[0.8125rem] text-ink-3">{hint}</span></span>
              </button>
            );
          })}
          {energy && <button type="button" onClick={() => { void set(null); close(); }} className="w-full rounded-lg px-3 py-2 text-left text-sm text-ink-3 hover:bg-hover">Clear</button>}
        </div>
      )}
    </Popover>
  );
}

function Notifications() {
  const all = useData((d) => d.notifications);
  const router = useRouter();
  const items = useMemo(() => [...all].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20), [all]);
  const unread = items.filter((n) => !n.read_at);
  const read = (ids: string[]) => {
    const at = new Date().toISOString();
    if (ids.length) void run("readNotifications", { ids }, { optimistic: { notifications: all.filter((n) => ids.includes(n.id)).map((n) => ({ ...n, read_at: at })) }, silent: true });
  };
  return (
    <Popover className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden max-sm:!right-[-2.75rem]" trigger={(p) => (
      <button type="button" {...p} aria-label={unread.length ? `Notifications, ${unread.length} unread` : "Notifications"} className="relative grid size-9 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-hover hover:text-ink">
        <Bell className="size-[1.125rem]" aria-hidden />
        {unread.length > 0 && <span className="num absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold text-on-primary" aria-hidden>{unread.length}</span>}
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Notifications</h2>
            {unread.length > 0 && <Button size="sm" variant="ghost" onClick={() => read(unread.map((n) => n.id))}>Mark all read</Button>}
          </div>
          <ul className="scroll-thin max-h-96 overflow-y-auto p-1.5">
            {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-3">Nothing yet. Deadlines and achievements show up here.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => { read(n.read_at ? [] : [n.id]); close(); router.push(n.href); }} className="w-full rounded-lg px-3 py-2.5 text-left hover:bg-hover">
                  <span className={clsx("block text-sm wrap-anywhere", n.read_at ? "text-ink-2" : "font-semibold")}>{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</span>
                  <span className="block text-[0.8125rem] text-ink-3">{n.body}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Popover>
  );
}

export async function signOut() {
  await browserClient().auth.signOut();
  window.location.assign("/");
}

function UserMenu({ mode }: { mode: Mode }) {
  const profile = useProfile();
  const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-hover";
  return (
    <Popover className="w-56 p-1.5" trigger={(p) => (
      <button type="button" {...p} aria-label="Account menu" className="ml-1 grid size-9 place-items-center rounded-full bg-violet-soft text-sm font-semibold text-violet-ink">{(profile.display_name || "?").charAt(0).toUpperCase()}</button>
    )}>
      {(close) => (
        <>
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-ink-3">{mode === "demo" ? "Demo workspace" : profile.display_name || "Your account"}</p>
          <Link href="/app/profile" onClick={close} className={item}><User className="size-4 text-ink-3" aria-hidden />Profile</Link>
          <Link href="/app/settings" onClick={close} className={item}><Settings className="size-4 text-ink-3" aria-hidden />Settings</Link>
          {mode === "demo" && <button type="button" className={item} onClick={() => { resetDemo(); close(); }}><RotateCcw className="size-4 text-ink-3" aria-hidden />Reset sample data</button>}
          {mode === "demo"
            // A full navigation, because this route clears the demo cookie.
            ? <a href="/demo/exit" className={item}><LogOut className="size-4 text-ink-3" aria-hidden />Leave the demo</a>
            : <button type="button" className={item} onClick={() => void signOut()}><LogOut className="size-4 text-ink-3" aria-hidden />Sign out</button>}
        </>
      )}
    </Popover>
  );
}

function BottomNav({ pathname }: { pathname: string }) {
  const [menu, setMenu] = useState(false);
  const [sun, tasks] = [NAV[0]!.items[0]!, NAV[0]!.items[1]!];
  const link = (href: string, label: string, Icon: typeof Sparkles) => (
    <Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} className={clsx("grid min-h-14 flex-1 place-content-center justify-items-center gap-0.5 text-[0.6875rem] font-medium", isActive(pathname, href) ? "text-violet-ink" : "text-ink-3")}>
      <Icon className="size-5" aria-hidden />{label}
    </Link>
  );
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t border-line bg-raised pb-[env(safe-area-inset-bottom)] md:hidden">
        {link(sun.href, sun.label, sun.icon)}
        {link(tasks.href, tasks.label, tasks.icon)}
        <button type="button" aria-label="New task" onClick={() => openQuickAdd()} className="mx-2 grid size-12 place-items-center rounded-2xl bg-primary text-on-primary"><Plus className="size-6" aria-hidden /></button>
        {link("/app/nova", "NOVA", Sparkles)}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" className="grid min-h-14 flex-1 place-content-center justify-items-center gap-0.5 text-[0.6875rem] font-medium text-ink-3"><Menu className="size-5" aria-hidden />More</button>
      </nav>
      <Modal open={menu} onClose={() => setMenu(false)} title="Go to" sheet><NavLinks pathname={pathname} onNavigate={() => setMenu(false)} /></Modal>
    </>
  );
}

