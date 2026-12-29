import { WarningIcon, WarningOctagonIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { debugHealth } from "@/views/admin/views/core/debug/health/health";

import { useDebugSources } from "./query";

export const DebugStatus = () => {
  const t = useTranslations("admin.global.nav.user_bar");
  const { issues } = debugHealth(useDebugSources());
  if (issues.length === 0) return null;

  const critical = issues.some(issue => issue.tone === "critical");
  const Icon = critical ? WarningOctagonIcon : WarningIcon;

  return (
    <span
      aria-label={t("debug_status", { count: issues.length })}
      className={cn(
        "group-data-[collapsible=icon]:bg-sidebar-accent ms-auto flex shrink-0 items-center gap-1 text-sm group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:end-0 group-data-[collapsible=icon]:top-0 group-data-[collapsible=icon]:rounded-full",
        critical ? FEEDBACK_TONE_TEXT.destructive : FEEDBACK_TONE_TEXT.warning,
      )}
      role="img"
    >
      <Icon
        aria-hidden
        className="size-4 group-data-[collapsible=icon]:size-3!"
        weight="duotone"
      />
      <SlidingNumber
        aria-hidden
        className="group-data-[collapsible=icon]:hidden"
        value={issues.length}
      />
    </span>
  );
};
