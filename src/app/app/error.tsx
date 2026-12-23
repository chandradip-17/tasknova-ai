"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button, EmptyState, LinkButton } from "@/components/ui/primitives";

export default function WorkspaceError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <EmptyState as="h1" icon={TriangleAlert} title="This page ran into a problem" action={<><Button variant="primary" icon={RefreshCw} onClick={reset}>Try again</Button><LinkButton href="/app">Go to Today</LinkButton></>}>Your data is safe. Only the display failed.</EmptyState>;
}
