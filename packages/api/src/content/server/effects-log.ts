import type { Context } from "hono";

import type { EventEmitResult } from "../../models/events";
import type { ContentId } from "../ids";

export const CONTENT_EFFECTS_LOG_PREFIX = "[content-effects]";

export const reportContentEventFailures = async (
  c: Context,
  {
    action,
    contentTypeId,
    event,
    itemId,
    locale,
  }: {
    action: string;
    contentTypeId: string;
    event: EventEmitResult | null;
    itemId: ContentId;
    /** Present only for a translation mutation. */
    locale?: string;
  },
): Promise<void> => {
  if (!event || event.failures.length === 0) return;

  const message = `${CONTENT_EFFECTS_LOG_PREFIX} ${JSON.stringify({
    action,
    contentTypeId,
    delivered: event.delivered,
    eventId: event.eventId,
    failures: event.failures.map(failure => ({
      error: failure.error,
      listener: `${failure.pluginId}:${failure.module}:${failure.listener}`,
    })),
    itemId,
    ...(locale === undefined ? {} : { locale }),
  })}`;

  try {
    await c.get("log").error(message);
  } catch {
    // The logger writes to the database, so it can fail like the transport did.
    // Neither may turn a committed write into a failed request.
    // oxlint-disable-next-line no-console
    console.error(`[VitNode] ${message}`);
  }
};
