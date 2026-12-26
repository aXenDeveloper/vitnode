import {
  BellIcon,
  ClockCounterClockwiseIcon,
  LockIcon,
} from "@phosphor-icons/react/ssr";
import { use } from "react";
import { useTranslations } from "use-intl";

import type { VerifyAdminUserEmail } from "@/views/admin/views/core/users/list/users-table-content";
import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { AdminNavContext } from "@/tanstack/admin/nav-context";

import type { UpdateAdminUser } from "./user-fields-content";
import type {
  RemoveAdminUserImage,
  UploadAdminUserImage,
} from "./user-images-content";
import type { AdminUserDetail } from "./user-query";
import type {
  UpdateAdminUserRoles,
  UserTemporaryRole,
} from "./user-roles-content";

import { UserIdentityCard } from "./user-identity-card";
import { UserPersonalCard, UserPreferencesCard } from "./user-profile-cards";
import { UserRolesCardContent } from "./user-roles-content";

export interface UserDetailProps {
  aiAccess?: React.ReactNode;
  canEdit: boolean;
  connectedAccounts: React.ReactNode;
  /** The GDPR erasure card; omitted without `users:can_delete`. */
  deleteAccount?: React.ReactNode;
  deletionNotice?: React.ReactNode;
  devices: React.ReactNode;
  notifications: React.ReactNode;
  onRemoveImage: RemoveAdminUserImage;
  onUpdate: UpdateAdminUser;
  onUpdateRoles: UpdateAdminUserRoles;
  onUploadImage: UploadAdminUserImage;
  onVerifyEmail: VerifyAdminUserEmail;
  presence?: React.ReactNode;
  /** The custom profile answers card; omitted without `users:can_view_profile_fields`. */
  profileFields?: React.ReactNode;
  /** The member's running temporary roles, for the roles editor. */
  runningTemporaryRoles?: UserTemporaryRole[];
  searchRoles: AdminRoleSearch;
  security: React.ReactNode;
  /** The member's temporary roles card, shown under their roles. */
  temporaryRoles?: React.ReactNode;
  /** The Terms of Service card; omitted without `legal:can_view_records`. */
  terms?: React.ReactNode;
  timeline: React.ReactNode;
  user: AdminUserDetail;
}

export const UserDetailContent = ({
  aiAccess,
  canEdit,
  connectedAccounts,
  deleteAccount,
  deletionNotice,
  devices,
  notifications,
  onRemoveImage,
  onUpdate,
  onUpdateRoles,
  onUploadImage,
  onVerifyEmail,
  presence,
  profileFields,
  runningTemporaryRoles,
  searchRoles,
  security,
  temporaryRoles,
  terms,
  timeline,
  user,
}: UserDetailProps) => {
  const t = useTranslations("admin.user.show.tabs");
  const customers = use(AdminNavContext)
    ?.nav.flatMap(group => group.items)
    .find(item => item.href === "/admin/commerce/customers");

  return (
    <div className="@container/user-detail mx-auto w-full max-w-7xl">
      <div className="grid items-start gap-6 @4xl/user-detail:grid-cols-[24rem_minmax(0,1fr)] @4xl/user-detail:grid-rows-[auto_1fr]">
        {deletionNotice ? (
          <div className="min-w-0 @4xl/user-detail:col-start-2">
            {deletionNotice}
          </div>
        ) : null}
        <aside
          aria-label={t("profileLabel")}
          className="flex min-w-0 flex-col gap-6 @4xl/user-detail:col-start-1 @4xl/user-detail:row-span-2 @4xl/user-detail:row-start-1"
        >
          <UserIdentityCard
            canEdit={canEdit}
            onRemoveImage={onRemoveImage}
            onUpdate={onUpdate}
            onUploadImage={onUploadImage}
            onVerifyEmail={onVerifyEmail}
            user={user}
          />
          {presence}
          <UserPersonalCard canEdit={canEdit} onUpdate={onUpdate} user={user} />
          {profileFields}
          <UserPreferencesCard
            canEdit={canEdit}
            onUpdate={onUpdate}
            user={user}
          />
          {customers && (
            <a
              className="text-primary underline-offset-4 hover:underline"
              href={customers.href + "?user=" + String(user.id)}
            >
              {customers.title}
            </a>
          )}
          <UserRolesCardContent
            canEdit={canEdit}
            id={user.id}
            onUpdateRoles={onUpdateRoles}
            role={user.role}
            searchRoles={searchRoles}
            secondaryRoles={user.secondaryRoles}
            temporaryRoles={runningTemporaryRoles}
          />
          {temporaryRoles}
          {terms}
          {connectedAccounts}
          {devices}
          {aiAccess}
          {deleteAccount}
        </aside>

        <Tabs
          className="min-w-0 gap-4 @4xl/user-detail:col-start-2"
          defaultValue="activity"
        >
          <h2 className="sr-only">{t("detailsLabel")}</h2>
          <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
            <TabsList className="w-full min-w-max">
              <TabsTrigger value="activity">
                <ClockCounterClockwiseIcon aria-hidden />
                {t("activity")}
              </TabsTrigger>
              <TabsTrigger value="notifications">
                <BellIcon aria-hidden weight="duotone" />
                {t("notifications")}
              </TabsTrigger>
              <TabsTrigger value="security">
                <LockIcon aria-hidden weight="duotone" />
                <span className="sm:hidden">{t("securityShort")}</span>
                <span className="hidden sm:inline">{t("security")}</span>
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsPanels className="overflow-clip">
            <TabsContent className="[--timeline-top:0px]" value="activity">
              {timeline}
            </TabsContent>
            <TabsContent value="notifications">{notifications}</TabsContent>
            <TabsContent value="security">{security}</TabsContent>
          </TabsPanels>
        </Tabs>
      </div>
    </div>
  );
};
