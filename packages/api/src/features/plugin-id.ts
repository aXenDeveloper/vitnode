/**
 * The plugin id an app's own features are served under. No package has this
 * name: their code is in the app's `src/features`.
 */
export const FEATURES_PLUGIN_ID = "features";
/** The one staff permission of a feature, in the permission module of its name. */
export const FEATURE_PERMISSION = "can_manage";

/** The type of a table's rows in the search index. */
export const featureItemType = (feature: string, table: string): string =>
  `app.${feature}.${table}`;
