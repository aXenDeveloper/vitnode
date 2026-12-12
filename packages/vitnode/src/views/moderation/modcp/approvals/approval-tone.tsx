import {
  BotIcon,
  FilePlusIcon,
  FilterIcon,
  LinkIcon,
  PencilIcon,
} from "lucide-react";
import { useTranslations } from "use-intl";

import type { ModcpApprovalItem, ModcpApprovalStatus } from "../modcp-query";
import type { ToneName } from "../report-tone";

import { Chip } from "../report-tone";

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

/**
 * Why the content filters held a submission: a filtered word, a link from a
 * new member, or the spam service's verdict. Nothing when they did not.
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
        <Chip icon={FilterIcon} key={reason.code} tone="warning">
          {t("filtered_word", { words: reason.words.join(", ") })}
        </Chip>
      );
    }
    if (reason.code === "new_member_link") {
      return (
        <Chip icon={LinkIcon} key={reason.code} tone="warning">
          {t("new_member_link")}
        </Chip>
      );
    }

    return (
      <Chip icon={BotIcon} key={reason.code} tone="destructive">
        {t("spam_suspected", { service: reason.service })}
      </Chip>
    );
  });
};
