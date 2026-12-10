export function parseBrowser(userAgent?: string | null) {
  const ua = userAgent ?? '';
  const browser =
    /\bTelegram(?:Webview)?\b/i.test(ua) ? 'Telegram'
    : /Edg(?:A|iOS)?\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS/.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : null;
  const operatingSystem =
    /Android/.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /CrOS/.test(ua) ? 'ChromeOS'
    : /Linux/.test(ua) ? 'Linux'
    : null;
  return { browser, operatingSystem };
}

/** A short description for Telegram's sign-in confirmation. */
export function describeBrowser(userAgent?: string) {
  const { browser, operatingSystem } = parseBrowser(userAgent);
  const name = browser ?? 'a browser';
  return operatingSystem ? `${name} on ${operatingSystem}` : name;
}
