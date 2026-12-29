import { LockIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import {
  Card,
  CardIcon,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";
import { EditStaffFormContent } from "@/views/admin/views/core/staff/edit/edit-staff-form-content";
import { StaffUserFormatContent } from "@/views/admin/views/core/staff/table/staff-user-format-content";

import type {
  AdminStaffEditRouteData,
  AdminStaffEditSubject,
} from "./edit-route";

import { RouteMessages } from "../../i18n/route-messages";
import { sharedPagePart } from "../../view-transitions/shared";
import { ADMIN_STAFF_EDIT_NAMESPACES } from "./edit-route";
import { useStaffSaveCallback } from "./query";

export interface AdminStaffEditRouteProps extends AdminStaffEditRouteData {
  /** Where a saved entry returns to. The host navigates; the package decides. */
  navigate: (href: string) => Promise<void> | void;
}

export const AdminStaffEditRouteContent = ({
  backHref,
  backLabel,
  families,
  grantedKeys,
  grantedScopes,
  id,
  navigate,
  plugins,
  subject,
  title,
  type,
  unrestricted,
}: AdminStaffEditRouteProps) => {
  const onSave = useStaffSaveCallback();

  return (
    <RouteMessages namespaces={ADMIN_STAFF_EDIT_NAMESPACES}>
      <div className="flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6">
        <StaffEditHeader
          backHref={backHref}
          backLabel={backLabel}
          subject={subject}
          title={title}
        />

        <StaffEditBody
          families={families}
          grantedKeys={grantedKeys}
          grantedScopes={grantedScopes}
          id={id}
          onSave={onSave}
          onSaved={async () => {
            await navigate(backHref);
          }}
          plugins={plugins}
          subject={subject}
          type={type}
          unrestricted={unrestricted}
        />
      </div>
    </RouteMessages>
  );
};

const StaffEditHeader = ({
  backHref,
  backLabel,
  subject,
  title,
}: {
  backHref: string;
  backLabel: string;
  subject: AdminStaffEditSubject;
  title: string;
}) => {
  const t = useTranslations("admin.staff.edit");

  return (
    <PageTitle
      className="mb-0"
      back={{ href: backHref, label: backLabel }}
      desc={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {t("subject")}
          {subject.role ? (
            <RoleFormat role={subject.role} {...sharedPagePart("title")} />
          ) : subject.user ? (
            <StaffUserFormatContent
              shared={sharedPagePart}
              user={subject.user}
            />
          ) : null}
        </div>
      }
      h1={title}
    />
  );
};

const StaffEditBody = ({
  families,
  grantedKeys,
  grantedScopes,
  id,
  onSave,
  onSaved,
  plugins,
  subject,
  type,
  unrestricted,
}: Omit<
  AdminStaffEditRouteProps,
  "backHref" | "backLabel" | "navigate" | "title"
> & {
  onSave: ReturnType<typeof useStaffSaveCallback>;
  onSaved: () => Promise<void>;
}) => {
  const t = useTranslations("admin.staff.edit");

  if (subject.protected || subject.self) {
    return (
      <Card className="max-w-2xl">
        <CardHeader>
          <CardIcon>
            <LockIcon weight="duotone" aria-hidden />
          </CardIcon>
          <CardTitle render={<h2 />}>{t("mode.label")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm leading-relaxed">
          {t(subject.protected ? "protected" : "self")}
        </CardContent>
      </Card>
    );
  }

  return (
    <EditStaffFormContent
      families={families}
      grantedKeys={grantedKeys}
      grantedScopes={grantedScopes}
      id={id}
      onSave={onSave}
      onSaved={onSaved}
      plugins={plugins}
      type={type}
      unrestricted={unrestricted}
    />
  );
};
