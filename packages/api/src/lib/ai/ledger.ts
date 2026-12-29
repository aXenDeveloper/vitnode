import type { AiActorType, AiResourceRef } from "./action";
import type { Decimal } from "./decimal";
import type { AiErrorCode } from "./errors";
import type { AiPricing } from "./pricing";
import type { AiCost, AiUsage } from "./usage-cost";

import { divideDecimal, parseDecimal } from "./decimal";

export const AI_POINTS_CONVERSION = {
  1: { usdPerPoint: "0.001" },
} as const;
export const AI_POINTS_CONVERSION_VERSION = 1;

export const usdToPoints = (
  usd: Decimal,
  version: keyof typeof AI_POINTS_CONVERSION = AI_POINTS_CONVERSION_VERSION,
): Decimal =>
  divideDecimal(usd, parseDecimal(AI_POINTS_CONVERSION[version].usdPerPoint));

/**
 * Default for `systemRequestsPerMinute`: the 15 requests a minute that Google
 * Gemini's free tier allows for its Flash Lite models.
 */
export const FREE_TIER_REQUESTS_PER_MINUTE = 15;

export interface AiSettingsSnapshot {
  altBatchSize: number;
  altEnabled: boolean;
  defaultMonthlyPoints: Decimal;
  enabled: boolean;
  historyRetentionDays: number;
  monthlyBudgetUsd: Decimal | null;
  systemConcurrency: number;
  systemMonthlyBudgetUsd: Decimal | null;
  /** Background runs the whole site may start in a minute. */
  systemRequestsPerMinute: number;
  timeZone: string;
  userConcurrency: number;
  userRequestsPerMinute: number;
}

export interface AiActionSettings {
  dailyLimit: null | number;
  enabled: boolean;
  fallbackModelId: null | string;
  instructions: null | string;
  maxInputCharacters: null | number;
  maxOutputTokens: null | number;
  maxRetries: null | number;
  maxSteps: null | number;
  modelId: null | string;
  timeoutMs: null | number;
}

export interface AiUserPolicy {
  dailyLimit: null | number;
  granted: boolean;
  monthlyPoints: Decimal | null;
}

export interface AiReservationRequest {
  actionKey: string;
  actorType: AiActorType;
  daily: null | { limit: null | number; permissionKey: string };
  globalMonthlyUsd: Decimal | null;
  idempotencyKey: null | string;
  leaseMs: number;
  model: { modelId: string; provider: string; providerModelId: string };
  now: Date;
  pluginId: string;
  promptVersion: number;
  resource: AiResourceRef | undefined;
  sourceFingerprint: null | string;
  systemConcurrency: number;
  systemMonthlyUsd: Decimal | null;
  systemRequestsPerMinute: number;
  timeZone: string;
  usd: Decimal | null;
  userConcurrency: number;
  userId: null | number;
  userMonthlyPoints: Decimal | null;
  userRequestsPerMinute: number;
}

export type AiReservationResult =
  | {
      code: AiErrorCode;
      ok: false;
      resetsAt?: Date;
      runId?: number;
    }
  | { ok: true; runId: number };

export interface AiCallStart {
  attempt: number;
  modelId: string;
  provider: string;
  providerModelId: string;
  runId: number;
  startedAt: Date;
}

export interface AiCallFinish {
  cost: AiCost;
  errorCode: null | string;
  finishedAt: Date;
  images: number;
  pricingSnapshot: AiPricing | null;
  providerModelId: null | string;
  providerRequestId: null | string;
  status: "failed" | "succeeded";
  usage: AiUsage;
}

export interface AiSettlement {
  delivered: boolean;
  errorCode: null | string;
  finishedAt: Date;
  outputSent?: boolean;
  status: "canceled" | "failed" | "succeeded" | "uncertain";
}

export interface AiSettlementResult {
  applied: boolean;
  chargedPoints: Decimal;
  chargedUsd: Decimal;
  costKnown: boolean;
}

export interface AiLedger {
  beginCall: (call: AiCallStart) => Promise<number>;
  finishCall: (callId: number, call: AiCallFinish) => Promise<void>;
  loadActionSettings: (actionKey: string) => Promise<AiActionSettings | null>;
  /** Settings for many actions in one read; actions without a row are absent. */
  loadActionSettingsMany: (
    actionKeys: string[],
  ) => Promise<Map<string, AiActionSettings>>;
  loadSettings: () => Promise<AiSettingsSnapshot>;
  markRunning: (runId: number, leaseExpiresAt: Date) => Promise<void>;
  reserve: (request: AiReservationRequest) => Promise<AiReservationResult>;
  /** One user's policy for many permissions, sharing the role lookups. */
  resolveUserPolicies: (args: {
    permissions: { defaultGranted: boolean; permissionKey: string }[];
    /** Already-loaded settings, to skip reading them again. */
    settings?: AiSettingsSnapshot;
    userId: number;
  }) => Promise<Map<string, AiUserPolicy>>;
  resolveUserPolicy: (args: {
    defaultGranted: boolean;
    permissionKey: string;
    /** Already-loaded settings, to skip reading them again. */
    settings?: AiSettingsSnapshot;
    userId: number;
  }) => Promise<AiUserPolicy>;
  settle: (
    runId: number,
    settlement: AiSettlement,
  ) => Promise<AiSettlementResult>;
}
