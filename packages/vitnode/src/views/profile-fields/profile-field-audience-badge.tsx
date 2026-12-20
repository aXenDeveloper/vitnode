import type { ProfileFieldAudience } from "@vitnode/api/lib/profile-fields/contract";

import {
  GlobeIcon,
  LockSimpleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";

const AUDIENCE_ICON = {
  members: UsersThreeIcon,
  owner: LockSimpleIcon,
  public: GlobeIcon,
  staff: LockSimpleIcon,
} as const;

/** Who will see the answer, beside the label. */
export const ProfileFieldAudienceBadge = ({
  audience,
}: {
  audience: ProfileFieldAudience;
}) => {
  const t = useTranslations("core.profile_fields.audience");
  const Icon = AUDIENCE_ICON[audience];

  return (
    <Badge className="shrink-0" variant="outline">
      <Icon aria-hidden weight="duotone" />
      {t(audience)}
    </Badge>
  );
};
