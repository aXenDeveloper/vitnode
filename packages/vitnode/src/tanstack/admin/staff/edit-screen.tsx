import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import { buttonVariants } from "@/components/ui/button";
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
      <div className="mx-auto w-full max-w-4xl p-4">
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
      desc={
        <div className="flex items-center gap-2">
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
    >
      <Link className={buttonVariants({ variant: "outline" })} to={backHref}>
        <ArrowLeftIcon aria-hidden />
        {backLabel}
      </Link>
    </PageTitle>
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

  if (subject.protected) {
    return <p className="text-muted-foreground">{t("protected")}</p>;
  }
  if (subject.self) {
    return <p className="text-muted-foreground">{t("self")}</p>;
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
