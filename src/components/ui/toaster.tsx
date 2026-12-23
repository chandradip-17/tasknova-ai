"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CircleAlert, CircleCheck, Info, Trophy, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { dismiss, useToasts } from "@/client/toast";

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info, award: Trophy };
const COLORS = { success: "text-good", error: "text-danger", info: "text-blue-ink", award: "text-violet-ink" };

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const ref = useRef<HTMLDivElement>(null);
  // Popover puts toasts in the top layer, above any open <dialog>.
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts.length]);
  return (
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 top-auto m-0 mx-auto w-[min(100%,26rem)] overflow-visible border-0 bg-transparent p-0 px-4 text-ink md:bottom-6">
      <div className="grid gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = ICONS[t.tone];
            return (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.18 }} className="pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-overlay py-2.5 pl-4 pr-2 shadow-pop">
                <Icon className={`size-[1.125rem] shrink-0 ${COLORS[t.tone]}`} aria-hidden />
                <p className="min-w-0 flex-1 text-sm">{t.text}</p>
                {t.action && <button type="button" className="rounded-md px-2 py-1 text-sm font-medium text-violet-ink hover:bg-hover" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
                <button type="button" aria-label="Dismiss" className="grid size-8 place-items-center rounded-md text-ink-3 hover:bg-hover" onClick={() => dismiss(t.id)}><X className="size-4" aria-hidden /></button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
