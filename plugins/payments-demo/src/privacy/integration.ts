import { defineCookieConsentIntegration } from "@vitnode/api/lib/cookie-consent-state";

/**
 * A vendor-neutral example integration: an analytics "SDK" whose sink is an
 * in-memory list, in the browser and on the server. Nothing leaves the site.
 * Enable it in AdminCP → System → Cookies & privacy to see the lifecycle.
 * Browser-safe.
 */
export const demoAnalyticsIntegration = defineCookieConsentIntegration({
  id: "demo-analytics",
  service: "Demo analytics",
  provider: { name: "This site (demo)", location: "In memory" },
  purposes: ["analytics"],
  revision: 1,
  description:
    "Counts page views and checkout steps in memory to demonstrate consent-aware analytics. Nothing is sent to another company.",
  storage: [
    {
      name: "demo_analytics_visitor",
      kind: "localStorage",
      party: "first",
      duration: "persistent",
      purpose: "A random id for this browser, so repeat views count once.",
    },
  ],
  events: ["page.viewed", "checkout.started", "checkout.created"],
  cleanup: {
    storage: "complete",
    vendorData:
      "Events already counted stay in the demo's memory until the server restarts.",
  },
});

/**
 * A second example that stays unconfigured until `PAYMENTS_DEMO_PIXEL_ID` is
 * set: the AdminCP lists it as needing configuration, and it never runs.
 * It has no browser code, so enabling it loads nothing.
 */
export const demoCampaignPixelIntegration = defineCookieConsentIntegration({
  id: "demo-campaign-pixel",
  service: "Demo campaign pixel",
  provider: {
    name: "Example Ads Ltd.",
    location: "European Union",
    privacyPolicyUrl: "https://ads.example.com/privacy",
  },
  purposes: ["marketing"],
  revision: 1,
  description:
    "Would measure which campaigns bring visitors to the shop. Shown to illustrate an integration that still needs its keys.",
  storage: [
    {
      name: "_exads",
      kind: "cookie",
      party: "third",
      domain: "ads.example.com",
      duration: { days: 90 },
      purpose: "Recognises a visitor across sites that use the same pixel.",
    },
  ],
  events: ["checkout.created"],
  cleanup: {
    storage: "none",
    vendorData:
      "Example Ads keeps its own cookie and data; delete them through its privacy policy.",
  },
});
