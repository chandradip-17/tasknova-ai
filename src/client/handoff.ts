"use client";

/** Carries a goal typed on the landing page into the workspace, without putting it in a URL. */
const KEY = "tasknova.goal";
export const stashGoal = (goal: string) => { try { sessionStorage.setItem(KEY, goal.slice(0, 1000)); } catch { /* they can type it again */ } };
export const peekGoal = (): string => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };
export const clearGoal = () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing stored */ } };
