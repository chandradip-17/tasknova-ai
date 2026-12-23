"use client";

import { VAPID_PUBLIC_KEY } from "@/core/public-env";
import { AppError } from "@/core/store";
import { request } from "./workspace";

export const pushAvailable = () => VAPID_PUBLIC_KEY !== "" && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new AppError("invalid", "Your browser is blocking notifications for this site. Allow them in the address bar, then try again.");
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  await request("/api/push", subscription.toJSON());
}

export async function disablePush(): Promise<void> {
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!subscription) return;
  await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
  await subscription.unsubscribe();
}
