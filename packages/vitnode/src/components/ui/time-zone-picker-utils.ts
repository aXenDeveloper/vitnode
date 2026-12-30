/**
 * Chrome, Node and Bun list these zones only under their former IANA names,
 * so searching for the current city would find nothing.
 */
const CURRENT_NAMES: Partial<Record<string, string>> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

/** The zone's current IANA name for display. Store the identifier itself. */
export const timeZoneLabel = (timeZone: string): string =>
  (CURRENT_NAMES[timeZone] ?? timeZone).replaceAll("_", " ");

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
