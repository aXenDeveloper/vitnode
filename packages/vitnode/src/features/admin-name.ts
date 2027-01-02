/** Where the AdminCP asks for the same rows: its session is not the site's. */
const ADMIN = "admin/";

/** What a feature is called in requests the AdminCP makes. */
export const adminFeature = (feature: string): string => `${ADMIN}${feature}`;

/** The feature itself, whoever asks. */
export const siteFeature = (feature: string): string =>
  feature.startsWith(ADMIN) ? feature.slice(ADMIN.length) : feature;
