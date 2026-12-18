import type {
  PersonalInformationFields,
  UserPersonalInformation,
} from "@vitnode/api/lib/user-personal-information";

import { fullNameOf } from "@vitnode/api/lib/user-personal-information";
import { useTranslations } from "use-intl";

import type { ProfileRole } from "@/views/profile/profile-query";

import { Badge } from "@/components/ui/badge";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { EyeIcon } from "@/icons/eye";
import { EyeSlashIcon } from "@/icons/eye-slash";
import { GlobeIcon } from "@/icons/globe";
import { PhoneIcon } from "@/icons/phone";
import { QuotesIcon } from "@/icons/quotes";
import { UserIcon } from "@/icons/user";

import { settingsSectionId } from "../settings-group";
import { OverviewFact } from "./overview-fact";
import { timeZoneLabel } from "./time-zone-update";

export interface ProfileSummaryUser extends UserPersonalInformation {
  email: string;
  emailVerified: boolean;
  name: string;
  secondaryRoles: ProfileRole[];
  timeZone: null | string;
}

export const ProfileSummary = ({
  fields,
  user,
}: {
  fields: PersonalInformationFields;
  user: ProfileSummaryUser;
}) => {
  const t = useTranslations("core.auth.settings.overview");

  return (
    <section
      className="min-w-0 scroll-mt-36 outline-none md:scroll-mt-24"
      id={settingsSectionId("personal")}
      tabIndex={-1}
    >
      <Frame data-slot="settings-card">
        <FrameHeader>
          <FrameTitle render={<h2 />}>{t("personalTitle")}</FrameTitle>
        </FrameHeader>
        <FramePanel render={<ul />}>
          {fields.firstName || fields.lastName ? (
            <OverviewFact
              icon={UserIcon}
              label={t("name")}
              value={fullNameOf({
                firstName: fields.firstName ? user.firstName : null,
                lastName: fields.lastName ? user.lastName : null,
              })}
            />
          ) : null}
          {fields.headline ? (
            <OverviewFact
              icon={QuotesIcon}
              label={t("headline")}
              value={user.headline}
            />
          ) : null}
          {fields.phone ? (
            <OverviewFact
              icon={PhoneIcon}
              label={t("phone")}
              value={user.phone}
            />
          ) : null}
          <OverviewFact
            badge={
              user.timeZone ? null : (
                <Badge variant="outline">{t("timeZoneAutoBadge")}</Badge>
              )
            }
            icon={GlobeIcon}
            label={t("timeZone")}
            value={
              user.timeZone ? timeZoneLabel(user.timeZone) : t("timeZoneAuto")
            }
          />
          {fields.showRealName ? (
            <OverviewFact
              icon={user.showRealName ? EyeIcon : EyeSlashIcon}
              label={t("realName")}
              value={
                user.showRealName ? t("realNameShown") : t("realNameHidden")
              }
            />
          ) : null}
        </FramePanel>
      </Frame>
    </section>
  );
};
