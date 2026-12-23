/** Row shapes. Names match the Postgres columns exactly, so no mapping layer is needed. */

export const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export const STATUSES = ["backlog", "todo", "in_progress", "completed", "archived"] as const;
export const ENERGIES = ["low", "medium", "high"] as const;
export const RECURRENCES = ["none", "daily", "weekdays", "weekly", "monthly"] as const;
export const COLORS = ["violet", "blue", "aqua", "amber", "rose", "green"] as const;

export type Priority = (typeof PRIORITIES)[number];
export type Status = (typeof STATUSES)[number];
export type Energy = (typeof ENERGIES)[number];
export type Recurrence = (typeof RECURRENCES)[number];
export type Color = (typeof COLORS)[number];
export type PlanSource = "claude" | "engine";

export interface Profile {
  id: string;
  display_name: string;
  headline: string;
  created_at: string;
  updated_at: string;
}

export interface Preferences {
  user_id: string;
  primary_goal: string;
  work_start_min: number;
  work_end_min: number;
  /** 0 = Sunday … 6 = Saturday */
  working_days: number[];
  theme: "system" | "light" | "dark";
  timezone: string;
  focus_minutes: number;
  break_minutes: number;
  current_energy: Energy | null;
  energy_set_at: string | null;
  notify_deadlines: boolean;
  notify_overdue: boolean;
  notify_daily_plan: boolean;
  notify_focus: boolean;
  notify_achievements: boolean;
  notify_push: boolean;
  notify_email: boolean;
  onboarded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: string;
  target_date: string | null;
  status: "active" | "completed" | "archived";
  source: "manual" | "ai" | "template";
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Milestone {
  id: string;
  user_id: string;
  goal_id: string;
  title: string;
  description: string;
  position: number;
  start_date: string | null;
  target_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  goal_id: string | null;
  name: string;
  description: string;
  color: Color;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  goal_id: string | null;
  milestone_id: string | null;
  project_id: string | null;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  /** 1–5: how much finishing this moves the needle, independent of urgency. */
  impact: number;
  energy: Energy;
  estimate_minutes: number;
  due_at: string | null;
  tags: string[];
  recurrence: Recurrence;
  position: number;
  postponed_count: number;
  source: "manual" | "ai" | "template" | "recurrence";
  last_activity_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskDependency {
  id: string;
  user_id: string;
  task_id: string;
  depends_on_id: string;
  created_at: string;
}

export interface Subtask {
  id: string;
  user_id: string;
  task_id: string;
  title: string;
  done: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Attachment {
  id: string;
  user_id: string;
  task_id: string;
  kind: "link" | "file";
  name: string;
  url: string | null;
  storage_path: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

export interface ScheduleBlock {
  id: string;
  user_id: string;
  task_id: string | null;
  kind: "task" | "break";
  title: string;
  starts_at: string;
  ends_at: string;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  user_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  source: "manual" | "ics";
  external_id: string | null;
  created_at: string;
}

export interface FocusSession {
  id: string;
  user_id: string;
  task_id: string | null;
  planned_minutes: number;
  actual_seconds: number;
  status: "completed" | "abandoned";
  started_at: string;
  ended_at: string;
  created_at: string;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  achievement_code: string;
  unlocked_at: string;
}

export type LogKind =
  | "task_created"
  | "task_completed"
  | "task_postponed"
  | "focus_completed"
  | "goal_completed"
  | "day_planned"
  | "achievement"
  | "challenge";

export interface ProductivityLog {
  id: string;
  user_id: string;
  kind: LogKind;
  task_id: string | null;
  xp: number;
  minutes: number;
  meta: Record<string, unknown>;
  dedupe_key: string;
  occurred_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  kind: "deadline" | "overdue" | "daily_plan" | "focus" | "achievement";
  title: string;
  body: string;
  href: string;
  dedupe_key: string;
  read_at: string | null;
  delivered_at: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  user_id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  actions: unknown[];
  source: "user" | PlanSource;
  created_at: string;
}

export interface Tables {
  profiles: Profile;
  user_preferences: Preferences;
  goals: Goal;
  milestones: Milestone;
  projects: Project;
  tasks: Task;
  task_dependencies: TaskDependency;
  subtasks: Subtask;
  attachments: Attachment;
  schedule_blocks: ScheduleBlock;
  calendar_events: CalendarEvent;
  focus_sessions: FocusSession;
  user_achievements: UserAchievement;
  productivity_logs: ProductivityLog;
  notifications: Notification;
  ai_conversations: Conversation;
  ai_messages: Message;
}

export type TableName = keyof Tables;

/** Everything the workspace UI needs, held in memory on the client. */
export type Snapshot = { [K in TableName]: Tables[K][] };

export const TABLE_NAMES = [
  "profiles", "user_preferences", "goals", "milestones", "projects", "tasks", "task_dependencies", "subtasks",
  "attachments", "schedule_blocks", "calendar_events", "focus_sessions", "user_achievements", "productivity_logs",
  "notifications", "ai_conversations", "ai_messages",
] as const satisfies readonly TableName[];

export const primaryKey = (table: TableName): string => (table === "user_preferences" ? "user_id" : "id");

export const emptySnapshot = (): Snapshot =>
  Object.fromEntries(TABLE_NAMES.map((t) => [t, []])) as unknown as Snapshot;
