import {
  ArrowClockwiseIcon,
  ListDashesIcon,
  PencilIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DetailFrame } from "@/views/admin/views/core/shared/detail-frame";
import { IconDialogTrigger } from "@/views/admin/views/core/shared/icon-dialog-trigger";
import { ProfileFieldAudienceBadge } from "@/views/profile-fields/profile-field-audience-badge";
import { ProfileFieldGroups } from "@/views/profile-fields/profile-field-groups";
import { ProfileFieldValue } from "@/views/profile-fields/profile-field-value";
import {
  PROFILE_FIELDS_QUERY_ROOT,
  resolveProfileFieldText,
} from "@/views/profile-fields/profile-fields-query";

import { EditSheetContent } from "./edit-sheet-content";
import {
  adminUserProfileFieldsQueryOptions,
  updateAdminUserProfileFields,
} from "./user-profile-fields-query";

const UserProfileFieldsForm = React.lazy(
  async () => await import("./user-profile-fields-form"),
);

/**
 * A member's custom profile answers in the AdminCP, staff-only and private
 * ones included. Shown with `users:can_view_profile_fields`; editable with
 * `users:can_edit_profile_fields` (plus `can_edit_admin` for staff accounts).
 */
export const UserProfileFieldsCard = ({
  adminUserId,
  canEdit,
  userId,
}: {
  adminUserId: AdminIdentity;
  canEdit: boolean;
  userId: number;
}) => {
  const t = useTranslations("admin.user.show.profile_fields");
  const tFields = useTranslations("core.profile_fields");
  const tError = useTranslations("core.global.errors");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const options = adminUserProfileFieldsQueryOptions({ adminUserId, userId });
  const query = useQuery(options);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: options.queryKey }),
      queryClient.invalidateQueries({ queryKey: PROFILE_FIELDS_QUERY_ROOT }),
    ]);
  };
  const fields = query.data?.fields ?? [];

  if (query.isSuccess && fields.length === 0) return null;

  return (
    <DetailFrame
      action={
        canEdit && query.data ? (
          <Dialog onOpenChange={setOpen} open={open}>
            <IconDialogTrigger tooltip={t("edit")}>
              <PencilIcon aria-hidden weight="duotone" />
            </IconDialogTrigger>
            <EditSheetContent description={t("edit_desc")} title={t("title")}>
              <UserProfileFieldsForm
                data={query.data}
                onSaved={async () => {
                  await refresh();
                  setOpen(false);
                }}
                onStale={refresh}
                save={async body =>
                  await updateAdminUserProfileFields(userId, body)
                }
              />
            </EditSheetContent>
          </Dialog>
        ) : null
      }
      icon={ListDashesIcon}
      title={t("title")}
    >
      {query.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-3" role="alert">
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <WarningCircleIcon aria-hidden weight="duotone" />
            {t("load_error")}
          </p>
          <Button
            isLoading={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {tError("try_again")}
          </Button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          <ProfileFieldGroups fields={fields}>
            {items => (
              <dl className="divide-border -my-2.5 flex flex-col divide-y">
                {items.map(field => (
                  <div className="flex flex-col gap-1 py-2.5" key={field.id}>
                    <dt className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">
                        {resolveProfileFieldText(field.label, locale)}
                      </span>
                      <ProfileFieldAudienceBadge audience={field.audience} />
                    </dt>
                    <dd className="text-foreground text-sm leading-relaxed">
                      {field.value === null ? (
                        <span className="text-muted-foreground">
                          {tFields("not_set")}
                        </span>
                      ) : (
                        <ProfileFieldValue
                          field={{
                            choices: (field.settings.options ?? []).map(
                              option => ({
                                id: option.id,
                                label: option.label,
                              }),
                            ),
                            type: field.type,
                            value: field.value,
                          }}
                        />
                      )}
                      {field.pendingAudience ? (
                        <span className="text-muted-foreground block text-xs">
                          {t("pending_audience")}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </ProfileFieldGroups>
        </div>
      )}
    </DetailFrame>
  );
};
