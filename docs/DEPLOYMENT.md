# Deployment

TASKNOVA runs on Vercel and Supabase. The demo needs neither key nor database, so you can deploy first and connect services afterwards.

## 1. Supabase

1. Create a project.
2. Apply the migrations:

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```

   Or run the three files in `supabase/migrations` in order in the SQL editor.
3. Under Authentication, URL Configuration, set the site URL to your domain and add `https://<your-domain>/auth/callback` as a redirect URL.
4. Set up custom SMTP under Authentication before real use. The built-in mail service is limited.
5. Run the security advisor and confirm there are no unexpected warnings.

**Google sign-in (optional):** create an OAuth client in Google Cloud, enter it in Supabase under Authentication, Providers, then set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.

## 2. Vercel

Import the repository. The defaults are right. Add these environment variables:

| Variable | Needed for | Secret |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Links in emails and link previews. Defaults to your Vercel production address. | |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accounts | |
| `ANTHROPIC_API_KEY` | AI answers | Yes |
| `ANTHROPIC_MODEL` | Another model (optional) | |
| `DEMO_AI_ENABLED` | Live AI in the demo. Visitors spend your credit. | |
| `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` | Background notifications | Yes |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` | Web Push | |
| `VAPID_PRIVATE_KEY` | Web Push | Yes |
| `RESEND_API_KEY` | Daily email | Yes |
| `EMAIL_FROM` | Daily email, from a domain you verified | |

`NEXT_PUBLIC_` values are built into the site, so redeploy after changing them. Never put a secret behind that prefix.

Generate push keys with `npx web-push generate-vapid-keys`, and `CRON_SECRET` with any long random string.

`vercel.json` runs the notification job daily at 07:00 UTC. For a schedule closer to each person's morning, run it hourly on a plan that allows it. Repeated runs don't create duplicates.

## 3. Check it

Automated tests don't touch your live services, so go through this once:

- [ ] `/demo` opens and the guide reaches "Tour complete"
- [ ] Sign up, confirm the email, finish onboarding
- [ ] Add a task, reload, and see it still there
- [ ] Sign in as a second person and confirm the task isn't visible
- [ ] Request a password reset and use the link
- [ ] Create a plan and see it labelled as written by NOVA, not "Built-in template"
- [ ] Attach a file and open it
- [ ] Turn on push in Settings, then call the job:

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/cron/notifications
  ```

## Rolling back

Use Instant Rollback in Vercel for code. Migrations only move forward: fix a mistake with a new file.
