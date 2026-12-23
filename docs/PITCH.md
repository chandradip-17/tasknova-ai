# Pitch outline

**One line:** TASKNOVA turns a goal into today's next step, and shows its reasoning.

## Problem

To-do apps store intentions. They leave the hard parts to you: breaking a goal down, choosing what comes first, and finding the time. Lists grow, deadlines slip quietly, and the tool that should help becomes one more thing to feel behind on.

## Solution

One path from intention to finished work:

1. Say the goal.
2. Approve a plan.
3. See what comes first, and why.
4. Fit it into the real day.
5. Focus and finish.
6. Learn from what actually happened.

## Innovation

- **AI that proposes, code that guarantees.** The model suggests an order. A tested planner decides what fits, so no answer can book you past the end of your day.
- **Priorities you can check.** Each score is a sum of six visible factors.
- **Rescue before failure.** It compares the work due with the hours left and offers new dates while there's still time.
- **Kind by design.** It never labels people. Days off don't break streaks, and more than four hours of focus earns no extra points.
- **Works without AI.** If the model is unavailable, the built-in engine takes over and says so.

## Technology

Next.js, React and TypeScript. Supabase Postgres with row-level security. Claude with structured outputs. One rules engine shared by the demo, the server and the tests. The migrations are tested on real Postgres, and the whole journey in a real browser.

## Impact

For students, founders and freelancers with more ambition than hours. We have no user results yet and don't claim any. We would measure:

- the share of approved plans with a task finished in the first 48 hours
- how many at-risk deadlines are moved before they pass
- how close estimates get to real time over four weeks

## Scalability

- Requests hold no state, so servers can be added freely. AI limits are counted in the database.
- Rows are indexed and separated by owner.
- Priorities, planning and insights cost nothing to run. AI is used only for writing and conversation.
- **Next:** live calendar sync, paging for very large workspaces, hourly notifications, shared goals for teams.

## Questions to expect

**Is this a wrapper around a model?** Turn the model off and planning, priorities, rescue and insights still work. The demo does exactly that by default.

**What stops the AI from making a mess?** It can only suggest actions from a short list, on tasks you own, and each one waits for your press.

**What isn't finished?** Live Google and Outlook sync, teams, and in-app account deletion. Calendar import and export work today.
