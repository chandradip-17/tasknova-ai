"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "../ui/primitives";

/** Loaded after the page: they depend on the current date, and none are needed to read it. */
export const PriorityDemo = dynamic(() => import("./demos").then((m) => m.PriorityDemo), { ssr: false, loading: () => <Skeleton className="h-96 !rounded-2xl" /> });
export const DayDemo = dynamic(() => import("./demos").then((m) => m.DayDemo), { ssr: false, loading: () => <Skeleton className="h-52 !rounded-2xl" /> });
export const NovaDemo = dynamic(() => import("./demos").then((m) => m.NovaDemo), { ssr: false, loading: () => <Skeleton className="h-96 !rounded-2xl" /> });
