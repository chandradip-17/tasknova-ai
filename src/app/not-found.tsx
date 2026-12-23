"use client";

import { Compass } from "lucide-react";
import { EmptyState, LinkButton } from "@/components/ui/primitives";

export default function NotFound() {
  return <main id="main" className="grid min-h-dvh place-items-center"><EmptyState as="h1" icon={Compass} title="This page doesn't exist" action={<><LinkButton href="/app" variant="primary">Go to Today</LinkButton><LinkButton href="/">Home</LinkButton></>}>The link may be old, or the address has a typo.</EmptyState></main>;
}
