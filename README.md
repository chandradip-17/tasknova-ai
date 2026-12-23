# TASKNOVA

**Turn intentions into achievements.**

TASKNOVA turns a goal into a plan, tells you what to do next and why, fits the work into the hours you actually have, and shows you what got done. NOVA, its assistant, suggests changes. You decide which ones happen.

![The Today page](public/preview-dark.png)

## Try it in one minute

You need Node 20.9 or newer. No accounts or keys.

```bash
npm install

npm run dev
```

Open http://localhost:3000/demo. The demo is the real product running on sample data kept in your browser. A guide at the top walks through the [three-minute story](docs/DEMO_SCRIPT.md).

## What it does

| | |
|---|---|
| **Goal to plan** | Describe a goal. NOVA drafts phases, tasks, estimates, dates and dependencies. Edit or reject anything, then approve. Nothing is saved before that. |
| **Explained priorities** | Every task has a score from 0 to 100, a plain sum of six factors you can open and check. |
| **Day planner** | Packs tasks around your events, with breaks, never past your working hours. |
| **Focus mode** | A timer that survives reloads and records only minutes that really passed. |
| **NOVA** | Answers questions about your work and offers changes as buttons. |
| **Gentle nudges** | Notices work that keeps moving and offers a smaller step. |
| **Energy-aware ordering** | Say how much energy you have, and suitable tasks move up. |
| **Task Rescue** | Spots deadlines that no longer fit and proposes new dates for you to approve. |
| **Weekly review** | What went well, what slipped and what to try next, with every number checked. |
| **Insights and progress** | Charts, streaks and levels counted from your own activity. Long hours earn nothing extra. |

There are also lists and a board, subtasks, dependencies, repeats, tags, attachments, a month and week calendar with `.ics` import and export, notifications, voice input in supporting browsers, a command palette (`Ctrl K`), quick add (`N`), and light and dark themes.

## With and without keys

Everything optional has a real fallback, and the interface says which one you're getting.

| Service | With it | Without it |
|---|---|---|
| Supabase | Accounts, sync, storage | The demo works in full. Sign-up says accounts aren't open yet, and workspace links open the demo. |
| Claude API | NOVA writes plans, answers and reviews | The built-in engine does, using templates and rules, and is labelled |
| Web Push keys | Notifications when the app is closed | In-app notifications |
| Resend | Daily email | The setting is unavailable |
| Google sign-in | A "Continue with Google" button | Email and password |

## Set up accounts and AI

```bash
cp .env.example .env.local
```

1. Create a project at [supabase.com](https://supabase.com). Run the three files in `supabase/migrations` in order, in the SQL editor or with `npx supabase db push`.
2. Copy the project URL and the anon key into `.env.local`.
3. In Supabase, under Authentication, URL Configuration, add `http://localhost:3000/auth/callback` as a redirect URL.
4. For AI, put a Claude API key in `ANTHROPIC_API_KEY`. It is only ever read on the server.
5. Restart `npm run dev`.

The default model is `claude-opus-5-6`, which requires 30-day data retention on your Anthropic organization. Set `ANTHROPIC_MODEL` to use another. If a safety classifier declines a request, the API may retry it on a fallback model.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers production, Google sign-in, push and email.

## Tests

```bash
npm run check      # types, lint, unit, database and API tests
npm run test:e2e   # production build, then real browser tests (needs Chrome installed)
E2E_BASE_URL=https://your-site npx playwright test demo quality   # the same tests against a deployed site
```

| Suite | What it proves |
|---|---|
| `tests/unit` | Priority, planning, time zones, analytics, streaks. The planner is checked against 400 random days. |
| `tests/db` | The real migrations on real Postgres (PGlite): people can't read, change or link to each other's rows. |
| `tests/api` | The route handlers with sign-in: isolation, input validation, invalid AI output, AI outages, rate limits. |
| `tests/e2e` | The full demo story and account journey in Chrome, then every page at four sizes for overflow, console errors and WCAG 2.1 A and AA rules. |

The automated tests use a stand-in for Supabase's web API and a mocked model, so they need no credentials. They don't replace a check against your own Supabase project and API key after deploying.

## Read more

- [Architecture](docs/ARCHITECTURE.md): how it fits together, the database, security and known limits
- [Deployment](docs/DEPLOYMENT.md)
- [Pitch outline](docs/PITCH.md)
- [Three-minute demo script](docs/DEMO_SCRIPT.md)
