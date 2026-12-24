import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ApprovalResult } from "../../approval-mutations";
import type { ModcpApprovalDetail } from "../modcp-query";

/**
 * Shows the toast for a failed decision; `true` when there was one. A new
 * record that is `stale` only has to be read again, unlike a stale edit.
 */
export const useApprovalFailure = () => {
  const t = useTranslations("core.moderation.modcp.approvals.errors");

  return (
    result: ApprovalResult,
    kind: ModcpApprovalDetail["kind"],
  ): boolean => {
    if (result.ok) return false;
    const key =
      result.failure === "stale" && kind === "create"
        ? "stale_create"
        : result.failure;
    toast.error(t(`${key}.title`), { description: t(`${key}.desc`) });

    return true;
  };
};
