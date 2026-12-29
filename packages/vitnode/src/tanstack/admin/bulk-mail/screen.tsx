import { ArrowLeftIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { BULK_MAIL_EDITABLE_STATUSES } from "@vitnode/api/lib/bulk-mail/const";
import React from "react";
import { useTranslations } from "use-intl";

import {
  AdminStaffPermissionGate,
} from "@/components/staff-permission/provider";
import { buttonVariants } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { TablePendingSkeleton } from "@/tanstack/pending";
import {
  ADMIN_BULK_MAIL_PERMISSIONS,
} from "@/views/admin/views/core/shared/admin-permissions";
import {
  BulkMailEditor,
} from "@/views/admin/views/core/users/bulk-mail/bulk-mail-editor";
import {
  BULK_MAIL_LIST_HREF,
  bulkMailHref,
  BulkMailList,
  BulkMailListLoadError,
} from "@/views/admin/views/core/users/bulk-mail/bulk-mail-list";
import {
  adminBulkMailListQueryOptions,
  adminBulkMailQueryOptions,
} from "@/views/admin/views/core/users/bulk-mail/bulk-mail-query";
import {
  BulkMailSendingView,
} from "@/views/admin/views/core/users/bulk-mail/bulk-mail-sending-view";

import type {
  AdminBulkMailEditorRouteData,
  AdminBulkMailListRouteData,
} from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { ADMIN_BULK_MAIL_NAMESPACES } from "./route";

const ListScreen = ({ description, title }: AdminBulkMailListRouteData) => {
  const t = useTranslations("admin.bulk_mail.list");
  const adminUserId = useAdminIdentity();
  const [page, setPage] = React.useState(1);
  const query = useQuery(adminBulkMailListQueryOptions({ adminUserId, page }));

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 py-6 sm:px-6">
      <PageTitle className="mb-0" desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_BULK_MAIL_PERMISSIONS.create}>
          <Link className={buttonVariants()} to={`${BULK_MAIL_LIST_HREF}/new`}>
            <PlusIcon aria-hidden="true" />
            {t("create")}
          </Link>
        </AdminStaffPermissionGate>
      </PageTitle>

      {query.isPending ? (
        <TablePendingSkeleton />
      ) : query.isError && !query.data ? (
        <BulkMailListLoadError
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <BulkMailList
          data={query.data}
          isFetching={query.isFetching}
          onPage={setPage}
        />
      )}
    </div>
  );
};

export const AdminBulkMailListRouteContent = (
  props: AdminBulkMailListRouteData,
) => (
  <RouteMessages namespaces={ADMIN_BULK_MAIL_NAMESPACES}>
    <ListScreen {...props} />
  </RouteMessages>
);

const BackLink = () => {
  const t = useTranslations("admin.bulk_mail.editor");

  return (
    <Link
      className={buttonVariants({ variant: "outline" })}
      to={BULK_MAIL_LIST_HREF}
    >
      <ArrowLeftIcon aria-hidden="true" />
      {t("back")}
    </Link>
  );
};

const EditorScreen = ({
  adminUserId,
  id,
  title,
}: AdminBulkMailEditorRouteData & { id: number }) => {
  const t = useTranslations("admin.bulk_mail.editor");
  const router = useRouter();
  const query = useSuspenseQuery(
    adminBulkMailQueryOptions({ adminUserId, id }),
  );
  const mail = query.data;
  const editable = BULK_MAIL_EDITABLE_STATUSES.includes(mail.status);

  return (
    <div className="flex min-w-0 flex-col gap-6 px-4 py-6 sm:px-6">
      <PageTitle
        desc={editable ? t("edit_desc") : t("sending_desc")}
        h1={title}
      >
        <BackLink />
      </PageTitle>
      {editable ? (
        <BulkMailEditor
          key={`${mail.id}-${mail.updatedAt}`}
          mail={mail}
          onCreated={() => undefined}
          onDeleted={async () => {
            await router.navigate({ to: BULK_MAIL_LIST_HREF });
          }}
        />
      ) : (
        <BulkMailSendingView
          isRefetchError={query.isRefetchError}
          mail={mail}
        />
      )}
    </div>
  );
};

const CreateScreen = ({ title }: AdminBulkMailEditorRouteData) => {
  const t = useTranslations("admin.bulk_mail.editor");
  const router = useRouter();

  return (
    <div className="flex min-w-0 flex-col gap-6 px-4 py-6 sm:px-6">
      <PageTitle className="mb-0" desc={t("create_desc")} h1={title}>
        <BackLink />
      </PageTitle>
      <BulkMailEditor
        onCreated={async id => {
          await router.navigate({ to: bulkMailHref(id) });
        }}
        onDeleted={() => undefined}
      />
    </div>
  );
};

export const AdminBulkMailEditorRouteContent = (
  props: AdminBulkMailEditorRouteData,
) => (
  <RouteMessages namespaces={ADMIN_BULK_MAIL_NAMESPACES}>
    {props.id === null ? (
      <CreateScreen {...props} />
    ) : (
      <EditorScreen {...props} id={props.id} />
    )}
  </RouteMessages>
);
