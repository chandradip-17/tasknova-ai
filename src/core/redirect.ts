/** Only same-site paths are allowed, so a crafted link can't bounce someone elsewhere after sign-in. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) && !/[\r\n\t]/.test(next) ? next : "/app";
}
