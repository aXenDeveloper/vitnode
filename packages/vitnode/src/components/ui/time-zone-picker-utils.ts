export const timeZoneLabel = (timeZone: string): string =>
  timeZone.replaceAll("_", " ");

/** Include UTC and keep a saved alias even if this runtime omits it. */
export const supportedTimeZones = (saved?: null | string): string[] => {
  const zones = new Set(["UTC"]);
  try {
    for (const zone of Intl.supportedValuesOf("timeZone")) zones.add(zone);
  } catch {
    // Older runtimes can still display UTC and the current preference.
  }
  if (saved) zones.add(saved);

  return [...zones];
};
