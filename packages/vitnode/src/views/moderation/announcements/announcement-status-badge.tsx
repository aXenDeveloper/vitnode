import type { AnnouncementStatus } from "@vitnode/api/lib/announcements/const";

import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

const VARIANT: Record<
  AnnouncementStatus,
  React.ComponentProps<typeof Badge>["variant"]
> = {
  archived: "outline",
  draft: "secondary",
  expired: "outline",
  live: "success",
  paused: "warning",
  scheduled: "default",
};

export const AnnouncementStatusBadge = ({
  status,
}: {
  status: AnnouncementStatus;
}) => {
  const t = useTranslations("core.moderation.announcements.statuses");

  return <Badge variant={VARIANT[status]}>{t(status)}</Badge>;
};
