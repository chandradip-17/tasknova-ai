/** Values that are safe in the browser. Next.js inlines these at build time, so each must be read literally. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
export const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
export const accountsConfigured = SUPABASE_URL !== "" && SUPABASE_ANON_KEY !== "";

/** Presence means "use browser-local sample data". It grants access to nothing on the server. */
export const DEMO_COOKIE = "tasknova_demo";
export const DEMO_COOKIE_OPTIONS = { path: "/", maxAge: 60 * 60 * 24 * 7, sameSite: "lax" } as const;
