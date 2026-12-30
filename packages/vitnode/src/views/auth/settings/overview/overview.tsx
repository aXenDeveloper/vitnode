import type {
  PersonalInformationFields,
  UserPersonalInformation,
} from "@vitnode/api/lib/user-personal-information";

import {
  ArrowUpRightIcon,
  IdentificationCardIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { displayNameOf } from "@vitnode/api/lib/user-personal-information";
import { useFormatter, useTranslations } from "use-intl";

import type { UserImageEditor } from "@/views/profile/images/types";
import type { ProfileRole } from "@/views/profile/profile-query";

import { Avatar } from "@/components/avatar";
import { RoleFormat } from "@/components/role-format";
import { Badge } from "@/components/ui/badge";
import { userProfileHref } from "@/components/user-profile-href";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { SelfUserImageDialog } from "@/views/profile/images/self-image-dialog";

import type { UpdatePersonalInformation } from "./personal-update";
import type { UpdateTimeZone } from "./time-zone-update";

import {
  SettingsGroup,
  SettingsRow,
  settingsSectionId,
} from "../settings-group";
import { SettingsPageHeading } from "../settings-page-heading";
import { OverviewFact } from "./overview-fact";
import { ProfileForm } from "./profile-form";

/** Signed-in profile and account fields shown in the settings overview. */
export interface SettingsOverviewUser extends UserPersonalInformation {
  avatarColor: string;
  avatarUrl: null | string;
  /** When available, shown as the account's join date. */
  createdAt?: Date | string;
  email: string;
  emailVerified: boolean;
  id: number;
  name: string;
  nameCode: string;
  role: ProfileRole;
  secondaryRoles: ProfileRole[];
  timeZone: null | string;
}

/** Displays the signed-in member’s profile, permitted fields and account details. */
export const OverviewSettingsContent = ({
  aiPoints,
  preferences,
  canEditPersonalInfo,
  editor,
  personalFields,
  onTimeZoneUpdate,
  onUpdate,
  user,
}: {
  aiPoints?: React.ReactNode;
  canEditPersonalInfo: boolean;
  editor?: UserImageEditor;
  onTimeZoneUpdate: UpdateTimeZone;
  onUpdate: UpdatePersonalInformation;
  personalFields: PersonalInformationFields;
  /** Reading preferences, such as automatic translation. */
  preferences?: React.ReactNode;
  user: SettingsOverviewUser;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const profile = useTranslations("core.profile");
  const format = useFormatter();
  const joined = user.createdAt ? new Date(user.createdAt) : null;
  const displayName = displayNameOf({
    firstName: personalFields.firstName ? user.firstName : null,
    lastName: personalFields.lastName ? user.lastName : null,
    name: user.name,
    showRealName: personalFields.showRealName && user.showRealName,
  });

  const profileHref = userProfileHref(user.nameCode);

  return (
    <>
      <div
        className="flex min-w-0 scroll-mt-36 flex-col gap-4 outline-none md:scroll-mt-24"
        id={settingsSectionId("profile")}
        tabIndex={-1}
      >
        <SettingsPageHeading
          description={t("profileDesc")}
          page="overview"
          title={t("profileTitle")}
        />
        <ProfileForm
          avatar={
            <SettingsRow
              className="py-4"
              description={
                <RoleFormat className="max-w-full" role={user.role} />
              }
              label={
                <Link
                  className="inline-flex max-w-full items-center gap-1 text-base font-semibold underline-offset-4 hover:underline"
                  to={profileHref}
                >
                  <span
                    className="min-w-0 wrap-anywhere"
                    {...sharedItemPart(profileHref, "title")}
                  >
                    {displayName}
                  </span>
                  <ArrowUpRightIcon
                    aria-hidden
                    className="text-muted-foreground size-3.5 shrink-0 rtl:-scale-x-100"
                  />
                </Link>
              }
              media={
                <Avatar
                  alt=""
                  className="ring-border size-12 ring-1 sm:size-14"
                  loading="eager"
                  size={56}
                  user={{ ...user, name: displayName }}
                />
              }
            >
              {editor ? (
                <SelfUserImageDialog
                  editor={editor}
                  hasImage={user.avatarUrl !== null}
                  kind="avatar"
                  size="icon"
                />
              ) : null}
            </SettingsRow>
          }
          canEdit={canEditPersonalInfo}
          fields={personalFields}
          onTimeZoneUpdate={onTimeZoneUpdate}
          onUpdate={onUpdate}
          user={user}
        />
      </div>

      <SettingsGroup
        icon={IdentificationCardIcon}
        section="account"
        title={t("accountTitle")}
      >
        <OverviewFact label={t("nickname")} value={user.name} />
        <OverviewFact
          badge={
            user.emailVerified ? (
              <Badge variant="success">{t("emailVerified")}</Badge>
            ) : null
          }
          label={t("email")}
          value={user.email}
        />
        <OverviewFact
          label={t("role")}
          value={<RoleFormat role={user.role} />}
        />
        {user.secondaryRoles.length > 0 ? (
          <OverviewFact
            label={t("secondaryRoles")}
            value={
              <span className="flex flex-wrap gap-x-3 gap-y-1 @lg:justify-end">
                {user.secondaryRoles.map(role => (
                  <RoleFormat key={role.id} role={role} />
                ))}
              </span>
            }
          />
        ) : null}
        {joined ? (
          <OverviewFact
            label={profile("memberSince")}
            value={
              <time dateTime={joined.toISOString()}>
                {format.dateTime(joined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </time>
            }
          />
        ) : null}
      </SettingsGroup>
      {preferences}
      {aiPoints}
    </>
  );
};
