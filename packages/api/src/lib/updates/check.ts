import type { drizzle } from "drizzle-orm/postgres-js";

import { inArray, notInArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { UpdateCheckError } from "@/database/updates";
import type { UpdateChannel, UpdateManifest } from "@/lib/updates/manifest";

import { core_update_results, core_update_sources } from "@/database/updates";
import { runWithConcurrency } from "@/lib/run-with-concurrency";
import { parseUpdateManifest } from "@/lib/updates/manifest";

import type { UpdateComponent } from "./components";
import type {
  FetchUpdateSourceOptions,
  UpdateSourceFetchResult,
  UpdateSourceValidators,
} from "./fetch-source";

import { evaluateUpdate } from "./evaluate";
import { fetchUpdateSource, UpdateSourceError } from "./fetch-source";
import { startUpdateCheckHeartbeat } from "./heartbeat";
import {
  acquireUpdateCheckLease,
  releaseUpdateCheckLease,
  type UpdateCheckLease,
  UpdateCheckLeaseLostError,
  type UpdateCheckTx,
  withUpdateCheckLease,
} from "./lock";

type Db = ReturnType<typeof drizzle>;

const SOURCE_CONCURRENCY = 4;
const RESULT_BATCH_SIZE = 1000;
const excluded = alias(core_update_results, "excluded");

const MAX_ERROR_DETAIL = 300;

export type FetchUpdateSource = (
  url: string,
  options: Pick<FetchUpdateSourceOptions, "signal" | "validators">,
) => Promise<UpdateSourceFetchResult>;

export interface UpdateCheckSummary {
  components: number;
  failedSources: number;
  securityUpdates: number;
  sources: number;
  updates: number;
}

type SourceOutcome =
  | (UpdateSourceValidators & { document: UpdateManifest; error: null })
  | { error: UpdateCheckError };

const errorOf = (error: unknown): UpdateCheckError => {
  if (error instanceof UpdateSourceError) {
    return { code: error.reason, detail: error.detail };
  }

  return { code: "network", detail: null };
};

/** Only the packages this install checks: the stored copy stays small. */
const pick = (
  manifest: UpdateManifest,
  ids: readonly string[],
): UpdateManifest => ({
  packages: Object.fromEntries(
    ids.flatMap(id => {
      const entry = manifest.packages[id];

      return entry === undefined ? [] : [[id, entry] as const];
    }),
  ),
  schemaVersion: manifest.schemaVersion,
});

interface UpdateCheckLeaseScope {
  owner: string;
  signal: AbortSignal;
}

/**
 * The one check behind the daily cron job and the AdminCP button. Fetches every
 * distinct update source once, validates it, evaluates each component against
 * it and stores the outcome. A source that fails keeps its last valid copy -
 * and every finding computed from it - and only records the failure, so one
 * unreachable publisher neither blocks the others nor turns into "up to date".
 */
export const checkForUpdates = async ({
  channelOverride,
  components,
  coreVersion,
  db,
  fetchSource = fetchUpdateSource,
  lease,
  now = new Date(),
}: {
  channelOverride: null | UpdateChannel;
  components: readonly UpdateComponent[];
  coreVersion: null | string;
  db: Db;
  fetchSource?: FetchUpdateSource;
  lease: UpdateCheckLeaseScope;
  now?: Date;
}): Promise<UpdateCheckSummary> => {
  const write = async (
    signal: AbortSignal,
    run: (tx: UpdateCheckTx) => Promise<void>,
  ) => {
    signal.throwIfAborted();
    await withUpdateCheckLease(db, lease.owner, run);
  };

  const checked = components.filter(
    (component): component is UpdateComponent & { sourceUrl: string } =>
      component.sourceUrl !== null,
  );
  const bySource = Map.groupBy(checked, component => component.sourceUrl);

  const urls = [...bySource.keys()];

  lease.signal.throwIfAborted();
  const stored = new Map(
    urls.length === 0
      ? []
      : (
          await db
            .select()
            .from(core_update_sources)
            .where(inArray(core_update_sources.url, urls))
        ).map(row => [row.url, row]),
  );

  const summary: UpdateCheckSummary = {
    securityUpdates: 0,
    components: checked.length,
    failedSources: 0,
    sources: urls.length,
    updates: 0,
  };

  await runWithConcurrency(
    urls,
    SOURCE_CONCURRENCY,
    async (url, signal) => {
      const {
        document,
        etag = null,
        lastModified = null,
      } = stored.get(url) ?? {};
      const members = bySource.get(url) ?? [];
      const ids = members.map(component => component.id);
      const reusable =
        document && ids.every(id => Object.hasOwn(document.packages, id));

      let outcome: SourceOutcome;
      try {
        const response = await fetchSource(url, {
          signal,
          validators:
            reusable && (etag || lastModified) ? { etag, lastModified } : null,
        });

        if (response.kind === "not_modified") {
          outcome = reusable
            ? { document, etag, lastModified, error: null }
            : { error: { code: "http_error", detail: "unexpected 304" } };
        } else {
          const parsed = parseUpdateManifest(response.body);
          outcome = parsed.ok
            ? {
                document: pick(parsed.manifest, ids),
                error: null,
                etag: response.etag,
                lastModified: response.lastModified,
              }
            : {
                error: {
                  code:
                    parsed.reason === "unsupported_schema"
                      ? "unsupported_schema"
                      : "invalid_manifest",
                  detail: parsed.error.slice(0, MAX_ERROR_DETAIL),
                },
              };
        }
      } catch (error) {
        signal.throwIfAborted();
        outcome = { error: errorOf(error) };
      }

      // A failure updates only the attempt, preserving the last good source and findings.
      const attempt = { lastAttemptAt: now, lastError: outcome.error };
      const source = outcome.error
        ? attempt
        : {
            ...attempt,
            document: outcome.document,
            etag: outcome.etag,
            lastModified: outcome.lastModified,
            lastSuccessAt: now,
          };
      const common = {
        ...attempt,
        coreVersion,
        sourceUrl: url,
        lastSuccessAt: outcome.error ? null : now,
      };
      // A single upsert cannot target the same component twice. Last registration wins.
      const results = new Map<
        string,
        typeof core_update_results.$inferInsert
      >();
      for (const component of members) {
        const result = outcome.error
          ? null
          : evaluateUpdate({
              channelOverride,
              coreVersion,
              entry: outcome.document.packages[component.id],
              installed: component,
              isCore: component.kind === "core",
            });
        if (result) {
          summary.securityUpdates += result.securityUpdates.length;
          if (result.status === "update_available") summary.updates += 1;
        }
        results.set(component.id, {
          ...common,
          componentId: component.id,
          channel: result?.channel ?? null,
          hasUnknownVersion: component.hasUnknownVersion,
          result,
          versions: component.versions,
        });
      }
      const rows = [...results.values()];
      await write(signal, async tx => {
        await tx
          .insert(core_update_sources)
          .values({ url, ...source })
          .onConflictDoUpdate({ set: source, target: core_update_sources.url });
        for (let start = 0; start < rows.length; start += RESULT_BATCH_SIZE) {
          // One connection: a transaction runs its queries in order anyway.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await tx
            .insert(core_update_results)
            .values(rows.slice(start, start + RESULT_BATCH_SIZE))
            .onConflictDoUpdate({
              set: outcome.error
                ? attempt
                : {
                    ...common,
                    channel: excluded.channel,
                    hasUnknownVersion: excluded.hasUnknownVersion,
                    result: excluded.result,
                    versions: excluded.versions,
                  },
              target: core_update_results.componentId,
            });
        }
      });

      if (outcome.error) summary.failedSources += 1;
    },
    lease.signal,
  );

  // Removed plugins, and plugins that dropped their update source, leave no
  // result behind; neither does a source nothing points to any more.
  const checkedIds = checked.map(component => component.id);
  await write(lease.signal, async tx => {
    await tx
      .delete(core_update_results)
      .where(
        checkedIds.length === 0
          ? undefined
          : notInArray(core_update_results.componentId, checkedIds),
      );
    await tx
      .delete(core_update_sources)
      .where(
        urls.length === 0
          ? undefined
          : notInArray(core_update_sources.url, urls),
      );
  });

  return summary;
};

export type LockedUpdateCheck =
  | {
      reason: Extract<UpdateCheckLease, { acquired: false }>["reason"];
      retryAfterSeconds: number;
      status: "busy";
    }
  | { status: "completed"; summary: UpdateCheckSummary }
  | { status: "lease_lost" };

export const runLockedUpdateCheck = async ({
  manual,
  ...options
}: Omit<Parameters<typeof checkForUpdates>[0], "lease"> & {
  manual: boolean;
}): Promise<LockedUpdateCheck> => {
  const confirmedAt = Date.now();
  const lease = await acquireUpdateCheckLease(options.db, { manual });
  if (!lease.acquired) {
    return {
      reason: lease.reason,
      retryAfterSeconds: lease.retryAfterSeconds,
      status: "busy",
    };
  }

  const heartbeat = startUpdateCheckHeartbeat({
    confirmedAt,
    db: options.db,
    owner: lease.owner,
  });
  try {
    return {
      status: "completed",
      summary: await checkForUpdates({
        ...options,
        lease: { owner: lease.owner, signal: heartbeat.signal },
      }),
    };
  } catch (error) {
    if (error instanceof UpdateCheckLeaseLostError) {
      return { status: "lease_lost" };
    }
    throw error;
  } finally {
    await heartbeat.stop();
    await releaseUpdateCheckLease(options.db, lease.owner).catch(() => false);
  }
};
