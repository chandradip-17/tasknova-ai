"use client";

import { Info, MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { browserClient } from "@/client/supabase";
import { accountsConfigured, DEMO_COOKIE, GOOGLE_ENABLED } from "@/core/public-env";
import { safeNext } from "@/core/redirect";
import { Button, buttonClass, Field, LinkButton } from "../ui/primitives";

const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function explain(error: { code?: string; status?: number; message: string }): string {
  switch (error.code) {
    case "invalid_credentials": return "That email and password don't match. Try again, or reset your password.";
    case "email_not_confirmed": return "Confirm your email first. The link is in your inbox.";
    case "weak_password": return "Choose a stronger password. Longer is better.";
    case "same_password": return "That's already your password. Choose a new one.";
    case "user_already_exists": return "There's already an account with this email. Log in instead.";
    case "email_address_invalid": return "That address can't receive email. Check the spelling, or use a different one.";
    case "email_address_not_authorized": return "We can't send email to that address yet. You can still use the demo.";
    case "over_email_send_rate_limit": return "We've sent as many emails as we can for now. Try again in an hour.";
  }
  if (error.status === 429) return "Too many attempts. Wait a minute, then try again.";
  return error.status && error.status >= 400 && error.status < 500 ? "That didn't work. Check the details and try again." : "We couldn't reach the sign-in service. Try again in a moment.";
}

/** Signing in always means the real workspace, even if this browser was in the demo. */
const enter = (path: string) => { document.cookie = `${DEMO_COOKIE}=; Max-Age=0; path=/`; window.location.assign(path); };

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return <><h1 className="text-3xl font-semibold">{title}</h1>{children && <p className="mt-2 text-ink-2">{children}</p>}</>;
}
const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{text}</p> : null);

function NotConfigured() {
  return (
    <div className="grid gap-4">
      <div className="mb-2"><Heading title="Accounts aren’t open yet" /></div>
      <p className="flex gap-3 rounded-xl bg-sunken p-4 text-sm text-ink-2"><Info className="mt-0.5 size-4 shrink-0" aria-hidden /><span>The demo has every feature. Your changes stay in this browser, and there is nothing to sign up for.</span></p>
      <a href="/demo" className={buttonClass("primary", "lg", "w-full")}>Open the demo</a>
    </div>
  );
}

function Sent({ title, children }: { title: string; children: ReactNode }) {
  return <div role="status"><MailCheck className="mb-4 size-9 text-violet" aria-hidden /><Heading title={title}>{children}</Heading><p className="mt-6 text-sm text-ink-3">Nothing there after a few minutes? Check spam, or <button type="button" className="font-medium text-violet-ink hover:underline" onClick={() => window.location.reload()}>try again</button>.</p></div>;
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"form" | "google" | null>(null);
  const [error, setError] = useState<string | null>(params.get("error") === "link" ? "That link has expired or was already used. Log in, or ask for a new one." : null);
  const [touched, setTouched] = useState(false);
  const [sent, setSent] = useState(false);
  const signup = mode === "signup";
  const emailError = touched && !EMAIL.test(email) ? "Enter an email address, like you@example.com." : null;
  const passwordError = touched && (signup ? password.length < MIN_PASSWORD : !password) ? (signup ? `Use at least ${MIN_PASSWORD} characters.` : "Enter your password.") : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!EMAIL.test(email) || (signup ? password.length < MIN_PASSWORD : !password)) return;
    setBusy("form");
    const auth = browserClient().auth;
    const { data, error: failed } = signup
      ? await auth.signUp({ email, password, options: { data: { display_name: name.trim().slice(0, 80) }, emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding` } })
      : await auth.signInWithPassword({ email, password });
    if (failed) setError(explain(failed));
    else if (data.session) return enter(signup ? "/onboarding" : next);
    else setSent(true);
    setBusy(null);
  }
  async function google() {
    setBusy("google");
    const { error: failed } = await browserClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
    if (failed) { setError(explain(failed)); setBusy(null); }
  }

  if (!accountsConfigured) return <NotConfigured />;
  if (sent) return <Sent title="Check your email">We sent a link to {email}. Open it to finish setting up your account.</Sent>;
  return (
    <>
      <Heading title={signup ? "Start your journey" : "Welcome back"}>{signup ? <>Already have an account? <Link className="font-medium text-violet-ink hover:underline" href="/login">Log in</Link></> : <>New here? <Link className="font-medium text-violet-ink hover:underline" href="/signup">Create an account</Link></>}</Heading>
        <form noValidate className="mt-7 grid gap-4" onSubmit={submit}>
          {GOOGLE_ENABLED && <><Button size="lg" className="w-full" loading={busy === "google"} onClick={google}>Continue with Google</Button><p className="text-center text-sm text-ink-3">or use your email</p></>}
          <Problem text={error} />
          {signup && <Field label="Name" hint="Optional">{(p) => <input {...p} className="field !min-h-11" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>}
          <Field label="Email" error={emailError}>{(p) => <input {...p} type="email" className="field !min-h-11" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} />}</Field>
          <Field label="Password" error={passwordError} hint={signup ? `At least ${MIN_PASSWORD} characters` : undefined}>{(p) => <input {...p} type="password" className="field !min-h-11" autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={busy === "form"} className="w-full">{signup ? "Create account" : "Log in"}</Button>
          {!signup && <Link href="/forgot-password" className="justify-self-center text-sm text-ink-2 hover:text-ink hover:underline">Forgot your password?</Link>}
          <p className="text-center text-sm text-ink-3">Just looking? <a href="/demo" className="font-medium text-violet-ink hover:underline">Try the demo</a></p>
        </form>
    </>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  if (!accountsConfigured) return <NotConfigured />;
  if (sent) return <Sent title="Check your email">If {email} has an account, a reset link is on its way.</Sent>;
  return (
    <>
      <Heading title="Reset your password">We&apos;ll email you a link to choose a new one.</Heading>
        <form noValidate className="mt-7 grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (!EMAIL.test(email)) return setError("Enter an email address, like you@example.com.");
          setBusy(true);
          const { error: failed } = await browserClient().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
          setBusy(false);
          if (failed) setError(explain(failed)); else setSent(true);
        }}>
          <Field label="Email" error={error}>{(p) => <input {...p} type="email" className="field !min-h-11" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value.trim()); setError(null); }} />}</Field>
          <Button type="submit" variant="primary" size="lg" loading={busy}>Send the link</Button>
          <Link href="/login" className="justify-self-center text-sm text-ink-2 hover:underline">Back to log in</Link>
        </form>
    </>
  );
}

export function ResetForm() {
  const [session, setSession] = useState<"checking" | "ok" | "none">(accountsConfigured ? "checking" : "none");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (accountsConfigured) void browserClient().auth.getUser().then(({ data }) => setSession(data.user ? "ok" : "none")); }, []);

  if (!accountsConfigured) return <NotConfigured />;
  if (session === "checking") return <p role="status" className="text-ink-2">Checking your link…</p>;
  if (session === "none") return <><Heading title="This link has expired">Reset links work once, for a short time.</Heading><LinkButton href="/forgot-password" variant="primary" size="lg" className="mt-6">Send a new link</LinkButton></>;
  return (
    <>
      <Heading title="Choose a new password" />
      <form noValidate className="mt-7 grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
        setBusy(true);
        const { error: failed } = await browserClient().auth.updateUser({ password });
        if (!failed) return enter("/app");
        setError(explain(failed));
        setBusy(false);
      }}>
        <Field label="New password" error={error} hint={`At least ${MIN_PASSWORD} characters`}>{(p) => <input {...p} type="password" autoComplete="new-password" className="field !min-h-11" value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} />}</Field>
        <Button type="submit" variant="primary" size="lg" loading={busy}>Save password</Button>
      </form>
    </>
  );
}
