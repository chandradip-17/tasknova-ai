import clsx from "clsx";

/** Shared by server and client components. */
export type Variant = "primary" | "secondary" | "ghost" | "danger" | "nova";
export type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-raised text-ink border border-line-strong hover:bg-hover",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink",
  danger: "bg-danger-soft text-danger hover:bg-danger hover:text-bg",
  nova: "bg-violet-soft text-violet-ink hover:bg-violet hover:text-on-primary",
};
const SIZES: Record<Size, string> = { sm: "h-8 px-3 text-[0.8125rem] gap-1.5 rounded-lg", md: "h-10 px-4 text-sm gap-2 rounded-[0.625rem]", lg: "h-12 px-6 text-base gap-2 rounded-xl" };

export const buttonClass = (variant: Variant = "secondary", size: Size = "md", extra?: string) =>
  clsx("inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50", VARIANTS[variant], SIZES[size], extra);
