import type { Context } from "hono";

import { sha256Hex } from "@vitnode/api/content/auto-translate/sha256";
import {
  DEFAULT_AI_MODEL_CAPABILITIES,
  missingCapabilities,
} from "@vitnode/api/lib/ai/capabilities";
import {
  actionPermissions,
  type RegisteredAiAction,
} from "@vitnode/api/lib/ai/registry";
import { ensureServerSecret } from "@vitnode/api/lib/server-secret";
import { and, eq } from "drizzle-orm";
import { createHmac } from "node:crypto";

import type { Capabilities } from "@/contract/conversations";
import type { ChatsErrorCode } from "@/contract/errors";

import { chats_members } from "@/database/conversations";

import type { Access } from "../access";
import type { Actor, Db } from "../viewer";

import { loadAccess, loadMemberIds } from "../access";
import { refuse } from "../errors";
import { loadPreferences } from "../settings";
import { SUMMARIZE_AI_ACTION, TRANSLATE_AI_ACTION } from "./actions";

/** One AI feature for one member, before looking at any conversation. */
export interface AiFeature {
  /** What an administrator allows one run to read. */
  maxInputCharacters: number;
  /** The models a run may use, the first choice first. */
  modelIds: string[];
  /** `off`: AI, the action or a usable model is missing. `not_allowed`: the member's roles do not grant it. */
  status: "not_allowed" | "off" | "ready";
}

const SCOPE_SECRET_NAME = "chats_ai_scope";

const OFF: AiFeature = { maxInputCharacters: 0, modelIds: [], status: "off" };

/** Both chats AI features for a member, from the host's AI settings and role permissions. No provider call. */
export const loadAiFeatures = async (
  c: Context,
  userId: number,
): Promise<{ summarize: AiFeature; translate: AiFeature }> => {
  const ai = c.get("ai");
  const models = c.get("core").ai?.models ?? [];
  const actions = [TRANSLATE_AI_ACTION, SUMMARIZE_AI_ACTION].flatMap(
    key => ai.actions().find(key) ?? [],
  );
  if (models.length === 0 || actions.length === 0) {
    return { summarize: OFF, translate: OFF };
  }
  const ledger = ai.ledger();
  const settings = await ledger.loadSettings();
  if (!settings.enabled) return { summarize: OFF, translate: OFF };
  const [policies, overrides] = await Promise.all([
    ledger.resolveUserPolicies({
      permissions: actionPermissions(actions),
      settings,
      userId,
    }),
    ledger.loadActionSettingsMany(actions.map(action => action.key)),
  ]);

  const featureOf = (action: RegisteredAiAction | undefined): AiFeature => {
    if (!action) return OFF;
    const override = overrides.get(action.key);
    const usable = models
      .filter(
        model =>
          missingCapabilities(
            action.definition.requiredCapabilities,
            model.capabilities ?? DEFAULT_AI_MODEL_CAPABILITIES,
          ).length === 0,
      )
      .map(model => model.id);
    const primary = override?.modelId ?? usable[0];
    if (override?.enabled === false || !usable.includes(primary)) return OFF;
    const fallback = override?.fallbackModelId;

    return {
      maxInputCharacters:
        override?.maxInputCharacters ??
        action.definition.defaults.maxInputCharacters,
      modelIds: [
        ...new Set([
          primary,
          ...(fallback && usable.includes(fallback) ? [fallback] : []),
        ]),
      ],
      status: policies.get(action.permissionKey)?.granted
        ? "ready"
        : "not_allowed",
    };
  };
  const find = (key: string) => actions.find(action => action.key === key);

  return {
    summarize: featureOf(find(SUMMARIZE_AI_ACTION)),
    translate: featureOf(find(TRANSLATE_AI_ACTION)),
  };
};

/** Whether the site lets AI read this kind of conversation. */
export const isAiOn = ({
  conversation,
  settings,
}: Pick<Access, "conversation" | "settings">): boolean =>
  conversation.kind === "global"
    ? settings.globalAiEnabled
    : settings.privateAiEnabled;

/** What everyone concerned agreed to, right now. */
export interface AiConsent {
  /** Whose messages may be sent; `null` for anyone's, in the global chat. */
  authorIds: null | ReadonlySet<number>;
  /**
   * Hash of the conversation, its members with their consent, and the site's
   * settings. Anything made under another scope is void.
   */
  scope: string;
}

/**
 * The consent AI on this conversation rests on, or `null` when it is missing:
 * of every active participant in a direct or group conversation, of the viewer
 * alone in the global chat. Never tell the client who it was. Messages of
 * people who left are not covered: they can no longer refuse.
 */
export const loadAiConsent = async (
  db: Db,
  { conversation, preferences, settings }: Access,
): Promise<AiConsent | null> => {
  const base = [2, conversation.id, conversation.kind, settings.revision];
  if (conversation.kind === "global") {
    return preferences.aiGlobal
      ? { authorIds: null, scope: sha256Hex(JSON.stringify(base)) }
      : null;
  }
  const memberIds = await loadMemberIds(db, conversation.id);
  const choices = await loadPreferences(db, settings, memberIds);
  if (
    memberIds.length === 0 ||
    memberIds.some(id => !choices.get(id)?.aiPrivate)
  ) {
    return null;
  }
  const members = [...memberIds]
    .sort((a, b) => a - b)
    .map(id => [id, choices.get(id)?.aiRevision ?? 0]);

  return {
    authorIds: new Set(memberIds),
    scope: sha256Hex(JSON.stringify([...base, members])),
  };
};

/**
 * The consent scope plus what this viewer can see: their stays, blocks and
 * ignores, and their own AI choice. Hidden messages are checked one by one.
 */
export const viewerScope = async (
  db: Db,
  access: Access,
  consent: AiConsent,
): Promise<string> => {
  const stays = await db
    .select({
      after: chats_members.visibleAfter,
      id: chats_members.id,
      until: chats_members.visibleUntil,
    })
    .from(chats_members)
    .where(
      and(
        eq(chats_members.conversationId, access.conversation.id),
        eq(chats_members.userId, access.viewer.id),
      ),
    )
    .orderBy(chats_members.id);
  const sorted = (ids: ReadonlySet<number>) => [...ids].sort((a, b) => a - b);

  return sha256Hex(
    JSON.stringify([
      consent.scope,
      access.viewer.id,
      access.preferences.aiRevision,
      stays.map(stay => [stay.id, stay.after, stay.until]),
      sorted(access.relations.blocked),
      sorted(access.relations.ignored),
    ]),
  );
};

export interface AiGate {
  access: Access;
  consent: AiConsent;
}

/** Access, the site's switch and consent, read live; refuses when one is missing. */
export const loadAiGate = async (
  c: Context,
  db: Db,
  { conversationId, viewer }: { conversationId: number; viewer: Actor },
): Promise<AiGate> => {
  const access = await loadAccess(c, db, { conversationId, viewer });
  if (!isAiOn(access)) return refuse("ai_unavailable");
  const consent = await loadAiConsent(db, access);

  return consent ? { access, consent } : refuse("ai_consent");
};

/** The refusal for a feature that is not `ready`, or `null`. */
export const featureRefusal = (feature: AiFeature): ChatsErrorCode | null => {
  if (feature.status === "off") return "ai_unavailable";

  return feature.status === "not_allowed" ? "not_allowed" : null;
};

/** The scope for the browser: its parts are easy to guess, such as how often a member changed their choice. */
const sealScope = async (db: Db, scope: string): Promise<string> =>
  createHmac("sha256", await ensureServerSecret(db, SCOPE_SECRET_NAME))
    .update(scope)
    .digest("base64url");

/**
 * The AI part of a conversation's `capabilities`, for the server's answer to
 * the browser. Everything is checked again when a feature is used.
 */
export const aiCapabilities = async (
  c: Context,
  db: Db,
  access: Access,
): Promise<
  Pick<Capabilities, "aiBlock" | "aiScope" | "canSummarize" | "canTranslate">
> => {
  const none = { aiScope: null, canSummarize: false, canTranslate: false };
  if (!isAiOn(access)) return { ...none, aiBlock: "off" };
  const { summarize, translate } = await loadAiFeatures(c, access.viewer.id);
  if (summarize.status !== "ready" && translate.status !== "ready") {
    const isOff = summarize.status === "off" && translate.status === "off";

    return { ...none, aiBlock: isOff ? "off" : "not_allowed" };
  }
  const consent = await loadAiConsent(db, access);
  if (!consent) return { ...none, aiBlock: "consent" };

  return {
    aiBlock: null,
    aiScope: await sealScope(db, consent.scope),
    canSummarize: summarize.status === "ready",
    canTranslate: translate.status === "ready",
  };
};
