/**
 * What `src/features/<name>/page.tsx` is written with. A feature without a
 * `page.tsx` gets a page made from the same parts.
 */
export { useFeature, useRows, useViewer } from "./features/context";
export { Action, Create, Editable, Toggle } from "./features/controls";
export { FeaturePage } from "./features/page";
export { Filters } from "./features/filters";
export { People, Replies } from "./features/relations";
export { RowCard, RowImage, Rows, Values } from "./features/rows";
export { Stars } from "./features/stars";
export type {
  FeatureName,
  FeatureRegistry,
  FeatureRelation,
  FeatureRow,
  FeatureTable,
} from "./features/types";
