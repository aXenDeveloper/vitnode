import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";
import type {
  SanctionType,
  WarningMessage,
  WarningStatus,
} from "@vitnode/api/lib/moderation/warnings";

import { latestSanctionEnd } from "@vitnode/api/lib/moderation/sanctions/policy";
import { SANCTION_TYPES } from "@vitnode/api/lib/moderation/warnings";

import type { ReportPerson } from "@/views/moderation/modcp/report-tone";
import type {
  AccountStatus,
  ModcpMemberStanding,
} from "@/views/moderation/warnings/warnings-api";

export interface StandingWarning {
  content: null | { title: null | string; url: null | string };
  expiresAt: Date | null;
  id: number;
  issuedAt: Date;
  issuedBy: null | ReportPerson | undefined;
  message: WarningMessage;
  overrideNote: null | string;
  points: number;
  reason: AccountStatus["warnings"][number]["reason"];
  reportId: null | number;
  revokedAt: Date | null;
  revokedBy: null | ReportPerson | undefined;
  revokeReason: null | string;
  staffNote: null | RichTextDocument;
  status: WarningStatus;
}

export interface StandingSuspension {
  active: boolean;
  endsAt: Date | null;
  id: number;
  lifted: boolean;
  liftedAt: Date | null;
  liftedBy: null | ReportPerson | undefined;
  liftReason: null | string;
  source: "manual" | "threshold" | null;
  startsAt: Date;
  thresholdPoints: null | number;
  type: SanctionType;
  warningId: null | number;
}

/** What restricts the member now, from their account or one of their roles. */
export interface StandingRestriction {
  endsAt: Date | null;
  /** `true` when a role alone is behind it, so it is not lifted here. */
  fromRole: boolean;
  type: SanctionType;
}

export interface ProfileStanding {
  activePoints: number;
  can: { lift: boolean; revoke: boolean; warn: boolean };
  hiddenWarnings: number;
  own: boolean;
  /** One per type, strongest first. */
  restrictions: StandingRestriction[];
  seeAllHref: string;
  suspensions: StandingSuspension[];
  warnings: StandingWarning[];
}

export type StandingEntry =
  | { at: Date; kind: "suspension"; suspension: StandingSuspension }
  | { at: Date; kind: "warning"; warning: StandingWarning };

const toOptionalDate = (value: Date | null | string) =>
  value === null ? null : new Date(value);

interface ActiveSanction {
  endsAt: Date | null | string;
  type: SanctionType;
}

const restrictionsOf = (
  account: readonly ActiveSanction[],
  inherited: readonly ActiveSanction[],
): StandingRestriction[] =>
  SANCTION_TYPES.flatMap(type => {
    const own = account.filter(sanction => sanction.type === type);
    const sources = [
      ...own,
      ...inherited.filter(sanction => sanction.type === type),
    ];
    if (sources.length === 0) return [];

    return [
      {
        endsAt: latestSanctionEnd(
          sources.map(source => toOptionalDate(source.endsAt)),
        ),
        fromRole: own.length === 0,
        type,
      },
    ];
  });

export const standingFromModcp = (
  data: ModcpMemberStanding,
): ProfileStanding => ({
  activePoints: data.activePoints,
  can: {
    lift: data.permissions.sanction,
    revoke: data.permissions.revoke,
    warn: data.permissions.warn,
  },
  hiddenWarnings: data.hiddenWarnings,
  own: false,
  restrictions: restrictionsOf(
    (data.sanctions ?? []).filter(sanction => sanction.active),
    data.inherited ?? [],
  ),
  seeAllHref: `/modcp/warnings?user=${data.user.id}`,
  suspensions: (data.sanctions ?? []).map(sanction => ({
    active: sanction.active,
    endsAt: toOptionalDate(sanction.endsAt),
    id: sanction.id,
    lifted: sanction.revokedAt !== null,
    liftedAt: toOptionalDate(sanction.revokedAt),
    liftedBy: sanction.revokedBy,
    liftReason: sanction.revokeReason,
    source: sanction.source,
    startsAt: new Date(sanction.startsAt),
    thresholdPoints: sanction.threshold?.points ?? null,
    type: sanction.type,
    warningId: sanction.warningId,
  })),
  warnings: data.warnings.map(warning => ({
    content: warning.content
      ? { title: warning.content.title, url: warning.content.url }
      : null,
    expiresAt: toOptionalDate(warning.expiresAt),
    id: warning.id,
    issuedAt: new Date(warning.issuedAt),
    issuedBy: warning.issuedBy,
    message: warning.message,
    overrideNote: warning.overrideNote,
    points: warning.points,
    reason: warning.reason,
    reportId: warning.reportId,
    revokedAt: toOptionalDate(warning.revokedAt),
    revokedBy: warning.revokedBy,
    revokeReason: warning.revokeReason,
    staffNote: warning.staffNote,
    status: warning.status,
  })),
});

export const standingFromAccountStatus = (
  data: AccountStatus,
): ProfileStanding => ({
  activePoints: data.activePoints,
  can: { lift: false, revoke: false, warn: false },
  hiddenWarnings: 0,
  own: true,
  restrictions: data.restrictions.map(({ endsAt, fromAccount, type }) => ({
    endsAt: toOptionalDate(endsAt),
    fromRole: !fromAccount,
    type,
  })),
  seeAllHref: "/settings/standing",
  suspensions: data.sanctions.map(sanction => ({
    active: sanction.active,
    endsAt: toOptionalDate(sanction.endsAt),
    id: sanction.id,
    lifted: sanction.revoked,
    liftedAt: toOptionalDate(sanction.liftedAt),
    liftedBy: undefined,
    liftReason: null,
    source: null,
    startsAt: new Date(sanction.startsAt),
    thresholdPoints: null,
    type: sanction.type,
    warningId: sanction.warningId,
  })),
  warnings: data.warnings.map(warning => ({
    content: warning.content,
    expiresAt: toOptionalDate(warning.expiresAt),
    id: warning.id,
    issuedAt: new Date(warning.issuedAt),
    issuedBy: undefined,
    message: warning.message,
    overrideNote: null,
    points: warning.points,
    reason: warning.reason,
    reportId: null,
    revokedAt: null,
    revokedBy: undefined,
    revokeReason: null,
    staffNote: null,
    status: warning.status,
  })),
});

export const standingEntries = (standing: ProfileStanding): StandingEntry[] =>
  [
    ...standing.warnings.map(warning => ({
      at: warning.issuedAt,
      kind: "warning" as const,
      warning,
    })),
    ...standing.suspensions.map(suspension => ({
      at: suspension.startsAt,
      kind: "suspension" as const,
      suspension,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

/** The strongest sanction on the account itself, which staff may lift here. */
export const activeSanctionOf = (standing: ProfileStanding) =>
  SANCTION_TYPES.flatMap(type =>
    standing.suspensions.filter(
      sanction => sanction.active && sanction.type === type,
    ),
  ).at(0);

export const suspensionHours = (suspension: StandingSuspension) =>
  suspension.endsAt
    ? Math.round(
        (suspension.endsAt.getTime() - suspension.startsAt.getTime()) /
          3_600_000,
      )
    : null;

export const elapsedShare = (from: Date, to: Date, now = Date.now()) => {
  const span = to.getTime() - from.getTime();
  if (span <= 0) return 1;

  return Math.min(Math.max((now - from.getTime()) / span, 0), 1);
};

export type StandingTarget =
  | null
  | { id: number; kind: "suspension" }
  | { id: number; kind: "warning" };

export type StandingConfirm =
  | null
  | { kind: "lift"; suspension: StandingSuspension }
  | { kind: "revoke"; warning: StandingWarning };
