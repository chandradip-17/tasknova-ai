import { BarChart3, CalendarDays, CalendarRange, ListChecks, Medal, NotebookPen, Sparkles, Sun, Target, Timer, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; icon: LucideIcon; keywords?: string }

export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Do", items: [
    { href: "/app", label: "Today", icon: Sun, keywords: "home dashboard" },
    { href: "/app/tasks", label: "Tasks", icon: ListChecks, keywords: "list board kanban" },
    { href: "/app/focus", label: "Focus", icon: Timer, keywords: "pomodoro timer" },
  ] },
  { group: "Plan", items: [
    { href: "/app/nova", label: "NOVA", icon: Sparkles, keywords: "assistant ai chat" },
    { href: "/app/goals", label: "Goals", icon: Target, keywords: "milestones roadmap" },
    { href: "/app/planner", label: "Day planner", icon: CalendarDays, keywords: "schedule rescue" },
    { href: "/app/calendar", label: "Calendar", icon: CalendarRange, keywords: "month week events import" },
  ] },
  { group: "Reflect", items: [
    { href: "/app/analytics", label: "Insights", icon: BarChart3, keywords: "analytics stats charts" },
    { href: "/app/review", label: "Weekly review", icon: NotebookPen, keywords: "report" },
    { href: "/app/progress", label: "Progress", icon: Medal, keywords: "xp level achievements streak" },
  ] },
];

export const isActive = (pathname: string, href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));
