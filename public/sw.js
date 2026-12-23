// Shows push notifications. Deliberately caches nothing, so users never see stale tasks.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* ignore malformed payloads */ }
  event.waitUntil(self.registration.showNotification(data.title || "TASKNOVA", { body: data.body || "", icon: "/icon.svg", data: { href: data.href || "/app" } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.href, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(clients.matchAll({ type: "window" }).then((open) => {
    const tab = open.find((c) => new URL(c.url).origin === self.location.origin);
    return tab ? tab.focus().then((c) => c.navigate(url.href)) : clients.openWindow(url.href);
  }));
});
