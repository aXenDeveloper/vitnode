import type { Client } from "./lib/client";
import type { DemoImageStore } from "./lib/images";
import type { MentionResolver } from "./lib/rich-text";
import type { DemoVideoStore } from "./lib/videos";

/** A demo account, signed in with its own user session. */
export interface DemoMember {
  client: Client;
  handle: string;
  id: number;
  name: string;
}

export interface DemoContext {
  /** Records that a member did something at `at`, for their join and last-seen dates. */
  activity: (userId: number, at: Date) => void;
  /** The admin account's AdminCP session, for staff-only setup. */
  admin: Client;
  /** How many days the demo timeline spans, ending now. */
  days: number;
  images: DemoImageStore;
  log: (line: string) => void;
  /** Every demo member by handle, `staff` included (the admin's user session). */
  member: (handle: string) => DemoMember;
  members: readonly DemoMember[];
  /** `@handle` → mention, for `richText`. */
  mention: MentionResolver;
  /** The end of the timeline: nothing is dated later. */
  now: Date;
  /** A demo role's id by its key in `DEMO_ROLES`. */
  role: (key: string) => number;
  /** Seeded, so a re-run with the same `--seed` reacts the same way. */
  random: () => number;
  videos: DemoVideoStore;
  /** Warning reason ids by key (`warnings.ts`); empty when they could not be set up. */
  warningReasons: ReadonlyMap<string, number>;
  /** Writes the run manifest, so an interrupted run can still be cleaned up. */
  save: () => Promise<void>;
}

/** Runs one SQL statement with `$1`-style parameters. */
export type DemoSql = (
  query: string,
  params?: (null | number | string)[],
) => Promise<Record<string, unknown>[]>;

/** Reads a public API path as a guest; `null` when a guest may not see it. */
export type DemoPublicReader = (
  path: string,
) => Promise<null | Record<string, unknown>>;
/** A record whose view count the demo sets, and spreads over days. */
export interface DemoViewedRecord {
  /** When it was published. */
  at: string;
  id: number;
  /**
   * An article that was shared around: what readers write under it. Only the
   * showcase uses it.
   */
  readers?: readonly string[];
  /** When it was hidden; it collects no views after. */
  until?: string;
  views: number;
}

/** Records of one type a run made, by the table they are in. */
export interface DemoPosts {
  ids: number[];
  table: string;
  type: string;
}

/** What a module's records mean for Advanced Analytics. */
export interface DemoAnalyticsFacts {
  /** The forums the run created, by their key in `DEMO_FORUMS`. */
  forums?: { id: number; key: string }[];
  viewed: { contentTypeId: string; records: DemoViewedRecord[] };
}

/**
 * One area of VitNode the demo fills (forum, blog, …). `state` is the module's
 * part of the run manifest: what it created, so `cleanup` can remove it, and
 * when each thing should look like it happened, for `backdate`.
 */
export interface DemoModule<TState extends object = object> {
  /** The records whose views are dated once everything is backdated. */
  analytics?: (state: TState) => DemoAnalyticsFacts;
  /**
   * Moves what `seed` created back to the times it planned, straight in the
   * database: the APIs always stamp "now". Runs inside one transaction.
   */
  backdate?: (
    sql: DemoSql,
    state: TState,
    readPublic: DemoPublicReader,
  ) => Promise<void>;
  /**
   * Removes what the APIs keep after `cleanup`, such as the slugs deleted
   * topics still reserve for redirects. Skipped without database access.
   */
  cleanupDatabase?: (sql: DemoSql, state: TState) => Promise<void>;
  cleanup: (
    admin: Client,
    state: TState,
    log: (line: string) => void,
  ) => Promise<void>;
  /**
   * Looks for content that would make `seed` fail, before the run creates
   * anything. `runs` are the earlier runs not cleaned up yet, oldest first,
   * that filled this module. Returns what is in the way, and the run that
   * made it when one did.
   */
  conflict?: (
    admin: Client,
    runs: readonly { runId: string; state: TState }[],
  ) => Promise<null | { runId?: string; what: string }>;
  description: string;
  id: string;
  initialState: () => TState;
  /**
   * The posts members answered to. Reports about them and reactions to them
   * outlive the posts, so cleanup removes those afterwards.
   */
  posts?: (state: TState) => DemoPosts[];
  /** Where to look at the result, printed when the run ends. Default `/<id>`. */
  path?: string;
  /** Redis key prefixes holding data `backdate` makes stale. */
  cachePrefixes?: string[];
  seed: (context: DemoContext, state: TState) => Promise<void>;
}

/** Defines a module with its state type checked. */
export const defineDemoModule = <TState extends object>(
  module: DemoModule<TState>,
): DemoModule<TState> => module;
