import type { ContentFieldDescriptor } from "./types";

import { CONTENT_ATTRIBUTION_SUFFIX } from "./const";

/** The response key a field's historical attribution is served under. */
export const contentAttributionKey = (field: string): string =>
  `${field}${CONTENT_ATTRIBUTION_SUFFIX}`;

export const hasHistoricalAttribution = (
  fieldValue: ContentFieldDescriptor | undefined,
): boolean =>
  fieldValue?.kind === "user" && fieldValue.historicalAttribution === true;
