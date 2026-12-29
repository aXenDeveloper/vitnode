import type { VitNodeApiConfig } from "@/vitnode.config";

/** Two 365-day ranges plus the 30 days a rolling month looks back. */
export const ANALYTICS_DEFAULT_RETENTION_DAYS = 760;

/** Below this a month of active members could not be told apart from none. */
export const ANALYTICS_MIN_RETENTION_DAYS = 60;

export interface AnalyticsSettings {
  /** Whether member activity and dated views are collected. */
  collect: boolean;
  /** Days collected facts are kept. */
  retentionDays: number;
}

/** `analytics` of the API config with its defaults applied. */
export const resolveAnalyticsSettings = (
  config: VitNodeApiConfig["analytics"],
): AnalyticsSettings => {
  const days = config?.retentionDays;

  return {
    collect: config?.collect ?? true,
    retentionDays:
      typeof days === "number" &&
      Number.isSafeInteger(days) &&
      days >= ANALYTICS_MIN_RETENTION_DAYS
        ? days
        : ANALYTICS_DEFAULT_RETENTION_DAYS,
  };
};
