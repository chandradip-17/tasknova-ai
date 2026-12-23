# Architecture

## The idea

The rules of the product live in `src/core`: plain TypeScript with no framework, network or database. The demo, the server and the tests all run that same code.

```mermaid
flowchart LR
  UI[React UI] -->|demo| Core
  UI -->|accounts: /api/rpc| API[Route handlers]
  API --> Core[src/core operations and engines]
  API -->|structured output| Claude[Claude API]
  Core --> Store{{Store}}
  Store --> Memory[MemoryStore: browser, tests]
  Store --> Postgres[SupabaseStore: Postgres with RLS]
```

| Folder | Holds |
|---|---|
| `src/core/engine` | Priority, planner, rescue, procrastination, analytics, gamification, recurrence, notifications, weekly review |
| `src/core/service.ts` | Every write in the product, as named operations with validated input |
| `src/core/nova.ts` | The actions NOVA may suggest, and the built-in answers |
| `src/server` | Sessions, Postgres store, AI provider, rate limits |
| `src/client` | Workspace state, demo data, timer, push |
| `src/components` | Interface |
| `src/app` | Routes |

## A write, step by step

1. The interface calls `run("completeTask", { id })`. Safe changes show at once and roll back if saving fails.
2. For accounts, `/api/rpc` checks the origin, reads the user from the session cookie, and validates the input.
3. `execute` runs the operation against the store and records exactly which rows changed.
4. That patch is returned and merged. Nothing is refetched, and success is only reported from a saved result.

The demo runs step 3 in the browser on a store kept in `localStorage`.

## AI

NOVA proposes and the server decides.

- **Structured output only.** Replies are parsed against a schema, then checked again: task ids must belong to the person, dates and sizes are clamped, dependency cycles are removed.
- **A fixed list of actions.** A suggestion can only name an operation from `src/core/nova.ts`. The model never sees SQL or a database connection, and nothing runs until the person presses the button.
- **Hard limits stay in code.** For a day plan the model suggests an order. The planner places the blocks, so it cannot exceed working hours.
- **Checked numbers.** If a weekly review mentions a number that isn't in the facts it was given, it is discarded and the built-in version is used.
- **Always a fallback.** No key, a timeout, a refusal or invalid output leads to the built-in engine, and the interface says so.
- **Limits.** Accounts get 8 requests a minute and 120 a day, counted in Postgres. Demo visitors get the built-in engine unless `DEMO_AI_ENABLED=true`.

## Priority score

| Factor | Points | |
|---|---|---|
| Deadline | 40 | Rises steadily as it approaches |
| Priority | 25 | Critical, high, medium, low |
| Impact | 15 | Your rating from 1 to 5 |
| Unblocks | 10 | Other tasks waiting on this |
| Effort | 5 | Short tasks get a small lift |
| Energy | 5 | Matches the level you set in the last 8 hours |

Blocked tasks keep 35% of their score. The same input always gives the same order.

## Database

Defined in `supabase/migrations`: schema, then security, then Supabase-specific features.

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--|| user_preferences : has
  users ||--o{ goals : owns
  goals ||--o{ milestones : "broken into"
  goals ||--o{ projects : groups
  goals ||--o{ tasks : drives
  milestones ||--o{ tasks : contains
  projects ||--o{ tasks : contains
  tasks ||--o{ subtasks : has
  tasks ||--o{ task_dependencies : "waits on"
  tasks ||--o{ attachments : has
  tasks ||--o{ schedule_blocks : "planned as"
  tasks ||--o{ focus_sessions : "worked in"
  users ||--o{ calendar_events : owns
  users ||--o{ productivity_logs : earns
  achievements ||--o{ user_achievements : "unlocked as"
  users ||--o{ notifications : receives
  users ||--o{ push_subscriptions : registers
  ai_conversations ||--o{ ai_messages : contains
```

- `productivity_logs` is the append-only record behind XP and history. XP is always the sum of that record, never a stored total. A unique `dedupe_key` stops an event from counting twice.
- `ai_usage` counts AI requests. Users can't read or write it directly.
- Check constraints repeat the important validation, so bad data is refused even if application code is wrong.

## Security

- **Row Level Security on every table.** Owners see their own rows and nobody else's. Ledgers can be added to but not edited.
- **Ownership in the foreign keys.** Links use `(id, user_id)`, so a task can't be attached to someone else's goal even with a known id.
- **The user comes from the session.** Ids in a request never decide who is acting.
- **Secrets stay on the server** in modules marked `server-only`. The service-role key is used by the notification job alone, behind `CRON_SECRET`.
- **Requests** are checked for origin, size and shape. Redirects accept local paths only. Push messages go only to known browser push services.
- **Headers:** a content security policy, no framing, no MIME sniffing, HSTS.

## Known limits

- Operations with several writes aren't wrapped in a database transaction. They run in a safe order and can be repeated, but an outage in the middle can leave a partly saved goal.
- The workspace loads as one snapshot. That is fast for thousands of tasks; larger accounts would need paging.
- People can add rows to their own XP ledger through the Supabase API, so XP isn't suitable for competition between users.
- The demo's AI limit is held in memory per server instance.
- Calendars use `.ics` import and export. Live Google or Outlook sync isn't built; `calendar_events.source` and `external_id` are there for it.
- Background notifications run once a day, and each run covers up to 1,000 people.
- Accounts can't be deleted from inside the app yet. Data can be exported in Settings.
- There are no teams or shared projects.
- The content security policy allows inline scripts, which Next.js needs without per-request nonces.
