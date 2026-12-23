import type { PersonalInformationFields } from "@vitnode/api/lib/user-personal-information";

import {
  ArrowUpRightIcon,
  AtIcon,
  CalendarDotsIcon,
  EnvelopeIcon,
  ShieldIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { displayNameOf } from "@vitnode/api/lib/user-personal-information";
import { useFormatter, useTranslations } from "use-intl";

import type { UserImageEditor } from "@/views/profile/images/types";
import type { ProfileRole } from "@/views/profile/profile-query";

import { Avatar } from "@/components/avatar";
import { RoleFormat } from "@/components/role-format";
import { Badge } from "@/components/ui/badge";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { userProfileHref } from "@/components/user-profile-href";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { SelfUserImageDialog } from "@/views/profile/images/self-image-dialog";

import type { UpdatePersonalInformation } from "./personal-update";
import type { ProfileSummaryUser } from "./profile-summary";
import type { UpdateTimeZone } from "./time-zone-update";

import { settingsSectionId } from "../settings-group";
import { SettingsPageHeading } from "../settings-page-heading";
import { OverviewFact } from "./overview-fact";
import { ProfileSheet } from "./profile-sheet";
import { ProfileSummary } from "./profile-summary";

/** Signed-in profile and account fields shown in the settings overview. */
export interface SettingsOverviewUser extends ProfileSummaryUser {
  avatarColor: string;
  avatarUrl: null | string;
  /** When available, shown as the account's join date. */
  createdAt?: Date | string;
  nameCode: string;
  role: ProfileRole;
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
  const tNav = useTranslations("core.auth.settings.nav");
  const profile = useTranslations("core.profile");
  const format = useFormatter();
  const joined = user.createdAt ? new Date(user.createdAt) : null;
  const displayName = displayNameOf({
    ...user,
    showRealName: personalFields.showRealName && user.showRealName,
  });

  return (
    <>
      <div className="@container flex flex-col gap-5">
        <SettingsPageHeading page="overview" title={tNav("overview")} />
        <section
          aria-label={t("profileTitle")}
          className="scroll-mt-36 outline-none md:scroll-mt-24"
          id={settingsSectionId("profile")}
          tabIndex={-1}
        >
          <Frame data-slot="settings-card">
            <FramePanel>
              <div className="flex flex-col gap-4 p-4 @lg:flex-row @lg:items-center @lg:p-5">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <Avatar
                    className="size-16 shrink-0"
                    loading="eager"
                    size={64}
                    user={{ ...user, name: displayName }}
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    <Link
                      className="text-foreground relative w-fit max-w-full text-lg font-semibold wrap-anywhere underline-offset-4 before:absolute before:inset-x-0 before:-inset-y-2 hover:underline"
                      to={userProfileHref(user.nameCode)}
                    >
                      <span
                        {...sharedItemPart(
                          userProfileHref(user.nameCode),
                          "title",
                        )}
                      >
                        {displayName}
                      </span>{" "}
                      <ArrowUpRightIcon
                        aria-hidden
                        className="text-muted-foreground inline size-4 align-middle"
                      />
                    </Link>
                    <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="truncate">@{user.nameCode}</span>
                      <RoleFormat role={user.role} />
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 [&>button]:min-h-10 max-md:[&>button]:min-h-11 @max-lg:[&>button:last-child]:flex-1 [&>button[aria-label]]:min-w-10 max-md:[&>button[aria-label]]:min-w-11">
                  {editor ? (
                    <SelfUserImageDialog
                      editor={editor}
                      hasImage={user.avatarUrl !== null}
                      kind="avatar"
                      size="icon"
                    />
                  ) : null}
                  <ProfileSheet
                    canEdit={canEditPersonalInfo}
                    fields={personalFields}
                    onTimeZoneUpdate={onTimeZoneUpdate}
                    onUpdate={onUpdate}
                    user={user}
                  />
                </div>
              </div>
            </FramePanel>
          </Frame>
        </section>
        <div className="grid items-start gap-4 @2xl:grid-cols-2">
          <ProfileSummary fields={personalFields} user={user} />

          <section
            className="min-w-0 scroll-mt-36 outline-none md:scroll-mt-24"
            id={settingsSectionId("account")}
            tabIndex={-1}
          >
            <Frame data-slot="settings-card">
              <FrameHeader>
                <FrameTitle render={<h2 />}>{t("accountTitle")}</FrameTitle>
              </FrameHeader>
              <FramePanel render={<ul />}>
                <OverviewFact
                  icon={AtIcon}
                  label={t("nickname")}
                  value={user.name}
                />
                <OverviewFact
                  badge={
                    user.emailVerified ? (
                      <Badge variant="success">{t("emailVerified")}</Badge>
                    ) : null
                  }
                  icon={EnvelopeIcon}
                  label={t("email")}
                  value={user.email}
                />
                <OverviewFact
                  icon={ShieldIcon}
                  label={t("role")}
                  value={<RoleFormat role={user.role} />}
                />
                {user.secondaryRoles.length === 0 ? null : (
                  <OverviewFact
                    icon={UsersIcon}
                    label={t("secondaryRoles")}
                    value={
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {user.secondaryRoles.map(role => (
                          <RoleFormat key={role.id} role={role} />
                        ))}
                      </span>
                    }
                  />
                )}
                {joined ? (
                  <OverviewFact
                    icon={CalendarDotsIcon}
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
              </FramePanel>
            </Frame>
          </section>
        </div>
      </div>

      {preferences}

      {aiPoints}
    </>
  );
};
