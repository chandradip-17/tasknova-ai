"use client";

import clsx from "clsx";
import { LoaderCircle, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { buttonClass, type Size, type Variant } from "./button-class";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react";

export { buttonClass };

export function Button({ variant = "secondary", size = "md", icon: Icon, loading, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; icon?: LucideIcon; loading?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)}>
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : Icon && <Icon className="size-4" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ variant = "secondary", size = "md", icon: Icon, className, children, ...rest }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size; icon?: LucideIcon }) {
  return (
    <Link {...rest} className={buttonClass(variant, size, className as string)}>
      {Icon && <Icon className="size-4" aria-hidden />}
      {children}
    </Link>
  );
}

export function IconButton({ label, icon: Icon, className, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={clsx("inline-grid size-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-hover hover:text-ink disabled:opacity-40", active ? "text-violet-ink" : "text-ink-3", className)}>
      <Icon className="size-[1.125rem]" aria-hidden />
    </button>
  );
}

export function Card({ className, ...rest }: ComponentProps<"section">) {
  return <section {...rest} className={clsx("card p-5 sm:p-6", className)} />;
}

export function CardTitle({ children, aside, hint }: { children: ReactNode; aside?: ReactNode; hint?: string }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{children}</h2>
        {hint && <p className="mt-0.5 text-sm text-ink-3">{hint}</p>}
      </div>
      {aside}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 wrap-anywhere">
        <h1 className="text-2xl font-semibold sm:text-[1.75rem]">{title}</h1>
        {description && <p className="mt-1 max-w-[62ch] text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

type Tone = "neutral" | "violet" | "blue" | "good" | "warn" | "danger";
const TONES: Record<Tone, string> = { neutral: "bg-hover text-ink-2", violet: "bg-violet-soft text-violet-ink", blue: "bg-blue-soft text-blue-ink", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger" };

export function Badge({ tone = "neutral", icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={clsx("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium", TONES[tone], className)}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

export function Progress({ value, label, tone = "violet", className }: { value: number; label: string; tone?: "violet" | "blue" | "good"; className?: string }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className={clsx("h-2 overflow-hidden rounded-full", { violet: "bg-violet-soft", blue: "bg-blue-soft", good: "bg-good-soft" }[tone], className)}>
      <div className={clsx("h-full origin-left rounded-full transition-transform duration-500 ease-out", { violet: "bg-violet", blue: "bg-blue", good: "bg-good" }[tone])} style={{ transform: `scaleX(${v / 100})` }} />
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string | null; children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode; className?: string }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={clsx("grid gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} role={error ? "alert" : undefined} className={clsx("text-[0.8125rem]", error ? "text-danger" : "text-ink-3")}>{note}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">{label}</label>
        {description && <p id={`${id}-d`} className="text-sm text-ink-3">{description}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} aria-describedby={description ? `${id}-d` : undefined} disabled={disabled} onClick={() => onChange(!checked)} className={clsx("relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-primary" : "bg-line-strong")}>
        <span className={clsx("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150", checked && "translate-x-4")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, size = "md", className }: { value: T | null; options: { value: T; label: string; icon?: LucideIcon }[]; onChange: (next: T) => void; label: string; size?: "sm" | "md"; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx("inline-flex rounded-[0.625rem] border border-line bg-sunken p-0.5", className)}>
      {options.map(({ value: v, label: text, icon: Icon }, i) => (
        <button
          key={v} type="button" role="radio" aria-checked={value === v} tabIndex={value === v || (value === null && i === 0) ? 0 : -1} onClick={() => onChange(v)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const n = (i + step + options.length) % options.length;
            onChange(options[n]!.value);
            (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
          }}
          className={clsx("inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors", size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[0.8125rem]", value === v ? "bg-raised text-ink shadow-card" : "text-ink-3 hover:text-ink")}
        >
          {Icon && <Icon className="size-3.5" aria-hidden />}
          {text}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, as: Heading = "h3", children, action }: { icon: LucideIcon; title: string; as?: "h1" | "h3"; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-4 py-10 text-center">
      <span className="mb-1 grid size-11 place-items-center rounded-xl bg-violet-soft text-violet-ink"><Icon className="size-5" aria-hidden /></span>
      <Heading className="font-semibold">{title}</Heading>
      {children && <p className="max-w-[44ch] text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={clsx("skeleton", className)} />;

/** Native <dialog>. `sheet` docks it to the right edge. */
export function Modal({ open, onClose, title, children, sheet, className, hideTitle, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; sheet?: boolean; className?: string; hideTitle?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Content stays mounted through the closing transition, then unmounts.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) {
      const timer = setTimeout(() => setMounted(false), 200);
      return () => clearTimeout(timer);
    }
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous; };
  }, [open]);

  if (!mounted) return null;
  return (
    <dialog
      ref={ref} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={clsx("modal scroll-thin", sheet ? "sheet w-[min(100%,34rem)]" : "w-[min(calc(100%-2rem),32rem)]", className)}
    >
      <div className="flex min-h-full flex-col">
        <div className={clsx("flex items-center justify-between gap-4 px-5 pt-5 sm:px-6", hideTitle && "sr-only")}>
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <IconButton label="Close" icon={X} onClick={onClose} className="-mr-2" />
        </div>
        <div className={clsx("flex-1", hideTitle ? "" : "px-5 pb-5 pt-4 sm:px-6 sm:pb-6")}>{children}</div>
        {footer && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-overlay px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </dialog>
  );
}

/** Asks before anything that can't be undone. */
export function ConfirmButton({ title, body, confirm, onConfirm, children, ...rest }: { title: string; body: string; confirm: string; onConfirm: () => void | Promise<unknown>; children: ReactNode } & Omit<ComponentProps<typeof Button>, "title" | "onClick">) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button {...rest} onClick={() => setOpen(true)}>{children}</Button>
      <Modal
        open={open} onClose={() => setOpen(false)} title={title} className="!w-[min(calc(100%-2rem),26rem)]"
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
          <Button variant="danger" loading={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); setOpen(false); }}>{confirm}</Button>
        </>}
      >
        <p className="text-ink-2 wrap-anywhere">{body}</p>
      </Modal>
    </>
  );
}

/** Closes on outside click and Escape, and returns focus to its button. */
export function Popover({ trigger, children, align = "end", className }: { trigger: (props: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "dialog" }) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": "dialog" })}
      {open && <div role="dialog" className={clsx("rise absolute top-full z-40 mt-2 rounded-2xl border border-line bg-overlay shadow-pop", align === "end" ? "right-0" : "left-0", className)}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
