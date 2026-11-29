/** Pick a default country from a browser locale such as "de-CH" or "en_GB". */
export function countryFromLocale(locale: string | undefined, available: ReadonlySet<string>) {
  if (!locale) return null;
  let region: string | undefined;
  try {
    region = new Intl.Locale(locale.replace("_", "-")).region;
  } catch {
    region = locale.split(/[-_]/)[1];
  }
  const code = region?.toUpperCase();
  return code && available.has(code) ? code : null;
}

/** Next calendar year in UTC, the wizard's default. */
export function defaultYear(now: Date = new Date()): number {
  return now.getUTCFullYear() + 1;
}
