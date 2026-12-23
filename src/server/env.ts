import "server-only";

const read = (name: string) => process.env[name]?.trim() || null;

/** Server-side configuration. Missing values switch a feature off; they never crash the app. */
export const env = {
  get serviceRoleKey() { return read("SUPABASE_SERVICE_ROLE_KEY"); },
  get cronSecret() { return read("CRON_SECRET"); },
  get anthropicKey() { return read("ANTHROPIC_API_KEY"); },
  get model() { return read("ANTHROPIC_MODEL") ?? "claude-opus-5-6"; },
  get demoAi() { return read("DEMO_AI_ENABLED") === "true"; },
  get vapid() {
    const publicKey = read("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
    const privateKey = read("VAPID_PRIVATE_KEY");
    return publicKey && privateKey ? { publicKey, privateKey, subject: read("VAPID_SUBJECT") ?? "mailto:admin@localhost" } : null;
  },
  get resend() {
    const key = read("RESEND_API_KEY");
    const from = read("EMAIL_FROM");
    return key && from ? { key, from } : null;
  },
};
