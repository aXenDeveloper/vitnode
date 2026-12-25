/** What the history enrichment added, as the run manifest keeps it. */

/**
 * Written before the first row is, in the same transaction's lifetime: a run
 * that dies in between leaves ids that match nothing, never rows nobody owns.
 */
export interface AnalyticsState {
  /** Comments added by the showcase, by content type. */
  comments: Record<string, number[]>;
  /** `owner` of this run's rows in `core_analytics_coverage`. */
  coverageOwner: string;
  /** User id → `YYYY-MM-DD:1011…`, one digit per day from that day on. */
  memberDays: Record<string, string>;
  reports: number[];
  timeline: { end: string; start: string };
  topics: number[];
  /** Showcase accounts; nobody can sign in to them. */
  users: number[];
  version: 1;
  /** Content type → record id → `YYYY-MM-DD:3,0,5`: views per day from that day on. */
  views: Record<string, Record<string, string>>;
}
