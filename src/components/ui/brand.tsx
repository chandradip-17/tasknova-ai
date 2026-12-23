import clsx from "clsx";

/** The nova star rising over its trajectory: a spark, and the path that gets it there. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={clsx("shrink-0", className)} aria-hidden>
      <path d="M17 2c1.3 8 4.4 11.1 12.4 12.4C21.4 15.7 18.3 18.8 17 26.8 15.7 18.8 12.6 15.7 4.6 14.4 12.6 13.1 15.7 10 17 2Z" fill="var(--violet)" />
      <path d="M3 26.5c7 3.2 17.5 2.4 24-3.5" fill="none" stroke="var(--blue)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 font-semibold tracking-[-0.01em]", className)}>
      <Mark className="size-7" />
      TASKNOVA
    </span>
  );
}

/** NOVA's avatar. */
export function NovaStar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={clsx("shrink-0", className)} aria-hidden>
      <path d="M12 1.5c1.3 7 3.2 8.9 10.5 10.5-7.3 1.6-9.2 3.5-10.5 10.5C10.7 15.5 8.8 13.6 1.5 12 8.8 10.4 10.7 8.5 12 1.5Z" fill="currentColor" />
    </svg>
  );
}
