import type { LegalVersionSummary } from "@vitnode/api/lib/legal";

import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

const VARIANT = {
  archived: "outline",
  effective: "success",
  upcoming: "warning",
} as const;

/** "Upcoming", "Effective" or "Archived", as text (never color alone). */
export const LegalStatusBadge = ({
  status,
}: {
  status: LegalVersionSummary["status"];
}) => {
  const t = useTranslations("core.legal.status");

  return <Badge variant={VARIANT[status]}>{t(status)}</Badge>;
};
