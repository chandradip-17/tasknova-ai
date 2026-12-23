/** Only real browser push services. Otherwise a stored "endpoint" could make our server call any address. */
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.port === "" && HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}
