import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Shell } from "@/components/app/shell";
import { accountsConfigured, DEMO_COOKIE } from "@/core/public-env";

export const metadata = { robots: { index: false } };

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const demo = (await cookies()).has(DEMO_COOKIE);
  if (!demo && !accountsConfigured) redirect("/login");
  return <Suspense><Shell mode={demo ? "demo" : "account"}>{children}</Shell></Suspense>;
}
