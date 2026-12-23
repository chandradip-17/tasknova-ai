"use client";

import { create } from "zustand";

export interface Toast {
  id: number;
  tone: "success" | "error" | "info" | "award";
  text: string;
  action?: { label: string; run: () => void };
}

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));
let next = 1;

function push(tone: Toast["tone"], text: string, action?: Toast["action"]) {
  const id = next++;
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, tone, text, action }] }));
  setTimeout(() => dismiss(id), tone === "error" || action ? 7000 : 4500);
}
export const dismiss = (id: number) => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

export const toast = {
  success: (text: string, action?: Toast["action"]) => push("success", text, action),
  error: (text: string) => push("error", text),
  info: (text: string) => push("info", text),
  award: (text: string) => push("award", text),
};
