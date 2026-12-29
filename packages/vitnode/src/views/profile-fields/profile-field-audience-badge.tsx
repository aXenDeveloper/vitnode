import type { ProfileFieldAudience } from "@vitnode/api/lib/profile-fields/contract";

import {
  GlobeIcon,
  LockSimpleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { useState } from "react";
import { useTranslations } from "use-intl";

import { AUTO_FORM_TIP_SLOT } from "@/components/form/common/tip";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const AUDIENCE_ICON = {
  members: UsersThreeIcon,
  owner: LockSimpleIcon,
  public: GlobeIcon,
  staff: LockSimpleIcon,
} as const;

/** Who will see the answer, beside the label, with a tooltip explaining it. */
export const ProfileFieldAudienceBadge = ({
  audience,
}: {
  audience: ProfileFieldAudience;
}) => {
  const t = useTranslations("core.profile_fields");
  const [open, setOpen] = useState(false);
  const tip = t(`audience_tip.${audience}`);
  const Icon = AUDIENCE_ICON[audience];

  return (
    <Tooltip onOpenChange={setOpen} open={open}>
      <TooltipTrigger
        closeOnClick={false}
        // Tooltips ignore touch, and the badge sits inside the field's label:
        // a tap opens the tooltip instead of focusing the control.
        onClick={event => {
          event.preventDefault();
          setOpen(true);
        }}
        render={
          // The slot keeps the form from focusing the badge on a failed save.
          <Badge
            aria-description={tip}
            className="shrink-0"
            data-slot={AUTO_FORM_TIP_SLOT}
            tabIndex={0}
            variant="outline"
          />
        }
      >
        <Icon aria-hidden weight="duotone" />
        {t(`audience.${audience}`)}
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
};
