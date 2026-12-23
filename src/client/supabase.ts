"use client";

import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/core/public-env";

export const browserClient = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
