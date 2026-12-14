import { z } from "zod";

import { LEGAL_TERMS_ACTIONS, zodLegalDocumentKind } from "@/lib/legal";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

/**
 * Staff saved a legal document draft in AdminCP → System → Legal documents.
 * Fires after the write has committed. Drafts are never public.
 */
export const legalDraftSavedEvent = defineEvent({
  pluginId,
  name: "legal.draft.saved",
  payload: z.object({
    kind: zodLegalDocumentKind,
    revision: z.number().int(),
    updatedById: z.number().int().nullable(),
  }),
});

/**
 * A Terms of Service or Privacy Policy version was announced. Fires after
 * the version, its email campaign and the audit entry have committed. The
 * version may become effective later (`effectiveAt`); no second event fires
 * at activation, because activation is derived from that timestamp.
 * Announcing over an upcoming version replaces it in place and fires again
 * with the same `versionId` and `replaced: true`.
 */
export const legalVersionAnnouncedEvent = defineEvent({
  pluginId,
  name: "legal.version.announced",
  payload: z.object({
    kind: zodLegalDocumentKind,
    versionId: z.number().int(),
    version: z.number().int(),
    action: z.enum(LEGAL_TERMS_ACTIONS),
    announcedAt: z.string(),
    effectiveAt: z.string(),
    publishedById: z.number().int().nullable(),
    /** `true` when an upcoming version was replaced in place (same number). */
    replaced: z.boolean(),
  }),
});

/**
 * A member accepted a Terms of Service version, at sign-up or on the
 * acceptance screen. Fires once per member and version, after commit; a
 * retried acceptance of the same version does not fire it again.
 */
export const legalTermsAcceptedEvent = defineEvent({
  pluginId,
  name: "legal.terms.accepted",
  payload: z.object({
    userId: z.number().int(),
    versionId: z.number().int(),
    version: z.number().int(),
    languageCode: z.string(),
    source: z.enum(["sign_up", "prompt"]),
  }),
});

/**
 * A member closed the notice of a Privacy Policy version. Informational
 * only: it is not consent and never counts as a Terms acceptance.
 */
export const legalPrivacyNoticeDismissedEvent = defineEvent({
  pluginId,
  name: "legal.privacy_notice.dismissed",
  payload: z.object({
    userId: z.number().int(),
    versionId: z.number().int(),
    version: z.number().int(),
  }),
});

export const legalEventDefinitions = [
  legalDraftSavedEvent,
  legalVersionAnnouncedEvent,
  legalTermsAcceptedEvent,
  legalPrivacyNoticeDismissedEvent,
];
