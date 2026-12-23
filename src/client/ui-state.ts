"use client";

import { create } from "zustand";

/** Overlays that can be opened from anywhere. */
export const useUi = create<{ openTask: string | null; quickAdd: boolean; palette: boolean; planGenerated: boolean; quickAddDefaults: { due_at?: string | null; goal_id?: string; milestone_id?: string } }>(() => ({
  openTask: null, quickAdd: false, palette: false, planGenerated: false, quickAddDefaults: {},
}));
export const openTask = (id: string | null) => useUi.setState({ openTask: id });
export const openQuickAdd = (defaults: { due_at?: string | null; goal_id?: string; milestone_id?: string } = {}) => useUi.setState({ quickAdd: true, quickAddDefaults: defaults });
