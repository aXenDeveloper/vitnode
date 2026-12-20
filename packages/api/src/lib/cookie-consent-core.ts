import {
  defineCookieConsentIntegration,
  REMEMBERED_INTEGRATION_ID,
} from "./cookie-consent-state";

/**
 * Core's own optional storage: conveniences the site remembers as a side
 * effect of using it, not settings a visitor chose. Disabled until an
 * administrator enables it in AdminCP → System → Cookies & privacy; while it
 * is disabled or refused, recent searches and the last sign-in method are not
 * remembered, and leftovers are removed. Browser-safe.
 */
export const rememberedConveniencesIntegration = defineCookieConsentIntegration(
  {
    id: REMEMBERED_INTEGRATION_ID,
    service: "Remembered searches and sign-in method",
    provider: { name: "This site" },
    purposes: ["preferences"],
    revision: 1,
    description:
      "Remembers your last searches and the sign-in method you used last on this device, so they are one tap away next time. Nothing leaves your browser.",
    storage: [
      {
        name: "vitnode-search-recent",
        kind: "localStorage",
        party: "first",
        duration: "persistent",
        purpose: "Your last five searches.",
      },
      {
        name: "vitnode-admin-search-recent",
        kind: "localStorage",
        party: "first",
        duration: "persistent",
        purpose: "The last AdminCP pages you opened from search.",
      },
      {
        name: "vitnode_last_sign_in_method",
        kind: "localStorage",
        party: "first",
        duration: "persistent",
        purpose: "Password, passkey or the single sign-on provider you used.",
      },
    ],
    events: [],
    cleanup: { storage: "complete" },
  },
);
