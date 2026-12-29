import {
  CalendarCheckIcon,
  FilePlusIcon,
  FunnelIcon,
  HourglassMediumIcon,
  LinkIcon,
  PencilIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { lineIcon } from "@/lib/line-icon";

import type { ModcpApprovalItem, ModcpApprovalStatus } from "../modcp-query";
import type { ToneName } from "../report-tone";

import { Chip } from "../report-tone";

const LinkLineIcon = lineIcon(LinkIcon);

export const APPROVAL_STATUS_TONE: Record<ModcpApprovalStatus, ToneName> = {
  approved: "success",
  cancelled: "muted",
  pending: "warning",
  rejected: "destructive",
  superseded: "muted",
};

export const ApprovalKindChip = ({
  kind,
}: {
  kind: ModcpApprovalItem["kind"];
}) => {
  const t = useTranslations("core.moderation.modcp.approvals.kinds");

  return (
    <Chip
      icon={kind === "create" ? FilePlusIcon : PencilIcon}
      tone={kind === "create" ? "info" : "muted"}
    >
      {t(kind)}
    </Chip>
  );
};

export const ApprovalStatusChip = ({
  status,
}: {
  status: ModcpApprovalStatus;
}) => {
  const t = useTranslations("core.moderation.modcp.approvals.statuses");

  return <Chip tone={APPROVAL_STATUS_TONE[status]}>{t(status)}</Chip>;
};

/** A sanction sent it here, so its author may not approve it themselves. */
export const ApprovalRequirementChip = ({
  requirement,
}: {
  requirement: ModcpApprovalItem["requirement"];
}) => {
  const t = useTranslations("core.moderation.modcp.approvals");

  return requirement ? (
    <Chip icon={HourglassMediumIcon} tone="warning">
      {t("requirement")}
    </Chip>
  ) : null;
};

/**
 * A new record whose author asked for a publication time: approving books it
 * rather than publishing. Nothing for an ordinary submission.
 */
export const ApprovalRequestedChip = ({
  item,
}: {
  item: Pick<ModcpApprovalItem, "kind" | "requestedPublishAt">;
}) => {
  const t = useTranslations("core.moderation.modcp.approvals");
  if (item.kind !== "create" || !item.requestedPublishAt) return null;

  return (
    <Chip icon={CalendarCheckIcon} tone="info">
      {t("requested_chip")}
    </Chip>
  );
};

/**
 * Why the content filters held a submission: a filtered word or a link from a
 * new member. Nothing when they did not.
 */
export const ApprovalFilterReasonChips = ({
  reasons,
}: {
  reasons: ModcpApprovalItem["filterReasons"];
}) => {
  const t = useTranslations("core.moderation.modcp.approvals.filter_reasons");

  return reasons.map(reason => {
    if (reason.code === "filtered_word") {
      return (
        <Chip
          className="h-auto min-h-6 max-w-full rounded-xl py-1 break-words whitespace-normal"
          icon={FunnelIcon}
          key={reason.code}
          tone="warning"
        >
          {t("filtered_word", { words: reason.words.join(", ") })}
        </Chip>
      );
    }

    return (
      <Chip icon={LinkLineIcon} key={reason.code} tone="warning">
        {t("new_member_link")}
      </Chip>
    );
  });
};
