import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { NovaStar, Wordmark } from "@/components/ui/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="TASKNOVA home" className="self-start"><Wordmark /></Link>
        <main id="main" className="m-auto w-full max-w-sm py-12"><Suspense>{children}</Suspense></main>
      </div>
      <aside className="relative hidden overflow-hidden border-l border-line bg-sunken lg:block" aria-hidden>
        <NovaStar className="absolute left-1/2 top-[38%] size-[26rem] -translate-x-1/2 -translate-y-1/2 text-violet opacity-90" />
        <svg viewBox="0 0 700 900" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full"><path d="M-40 610C180 700 520 610 760 320" className="trajectory fill-none stroke-blue" pathLength={1} strokeWidth="3" /></svg>
        <p className="absolute bottom-14 left-14 max-w-[14ch] text-4xl font-semibold leading-tight tracking-[-0.03em]">Turn intentions into achievements.</p>
      </aside>
    </div>
  );
}
