import { defineCookieConsentServerIntegration } from "@vitnode/api/lib/cookie-consent.server";

import {
  demoAnalyticsIntegration,
  demoCampaignPixelIntegration,
} from "./integration";

/** One event the server-side demo sink received. */
export interface DemoServerAnalyticsEntry {
  at: string;
  name: string;
  payload: Record<string, unknown>;
}

const SINK_LIMIT = 100;
const sink: DemoServerAnalyticsEntry[] = [];

/** What the server-side demo sink holds, newest last. Server-only. */
export const demoServerAnalyticsEvents =
  (): readonly DemoServerAnalyticsEntry[] => sink;

/**
 * The demo's server half: receives server events only under a trusted,
 * current grant, into a bounded in-memory list. The receipt is not kept.
 */
export const demoAnalyticsServerIntegration =
  defineCookieConsentServerIntegration({
    descriptor: demoAnalyticsIntegration,
    handle: (_c, event) => {
      sink.push({
        at: new Date().toISOString(),
        name: event.name,
        payload: event.payload,
      });
      if (sink.length > SINK_LIMIT) sink.splice(0, sink.length - SINK_LIMIT);
    },
  });

/**
 * The unconfigured example: listed in the AdminCP as needing configuration
 * until `PAYMENTS_DEMO_PIXEL_ID` is set, and never run before that.
 */
export const demoCampaignPixelServerIntegration =
  defineCookieConsentServerIntegration({
    descriptor: demoCampaignPixelIntegration,
    isConfigured: () => !!process.env.PAYMENTS_DEMO_PIXEL_ID,
  });
