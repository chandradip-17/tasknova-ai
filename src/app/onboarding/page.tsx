import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Onboarding } from "@/components/auth/onboarding";
import { accountsConfigured, DEMO_COOKIE } from "@/core/public-env";

export const metadata = { title: "Set up" };

export default async function Page() {
  const demo = (await cookies()).has(DEMO_COOKIE);
  if (!demo && !accountsConfigured) redirect("/login");
  return <Onboarding mode={demo ? "demo" : "account"} />;
}
