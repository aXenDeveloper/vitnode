import {
  ShieldCheckIcon,
  ArrowClockwiseIcon,
  PlusIcon,
  EyeSlashIcon,
} from "@phosphor-icons/react/ssr";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { loadStaffPermissionLabels } from "@/tanstack/admin/staff/edit-route";
import { fetcher } from "@/tanstack/fetcher";
import { isAdminRequestError } from "@/views/admin/admin-request";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import { DetailFrame } from "@/views/admin/views/core/shared/detail-frame";
import { staffLabelLookupFrom } from "@/views/admin/views/core/staff/staff-model";
import { LoadErrorEmpty } from "@/views/error/load-error";

import { adminUserQueryKey, type AdminUserDetail } from "./user-query";

const fetchDecisions = async (
  id: string,
  container: string,
  signal: AbortSignal,
) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/users",
    path: "/{id}/permissions",
    args: {
      params: { id: Number(id) },
      query: container ? { container: Number(container) } : {},
    },
    options: { signal },
  });
  return await readAdminJson(response, "member permissions");
};

type Decisions = Awaited<ReturnType<typeof fetchDecisions>>;
type RoleLabel = (roleId: number) => string;

const Decision = ({ allowed }: { allowed: boolean }) => {
  const t = useTranslations("admin.user.show.inspector");
  return (
    <Badge variant={allowed ? "success" : "destructive"}>
      {t(allowed ? "allowed" : "denied")}
    </Badge>
  );
};

const ContentAccess = ({
  access,
  role,
  scope,
}: {
  access: Decisions["access"];
  role: RoleLabel;
  scope: (id: string) => string;
}) => {
  const t = useTranslations("admin.user.show.inspector");
  return (
    <section className="divide-border divide-y">
      <h3 className="pb-2 font-semibold">{t("content")}</h3>
      {access.map(({ action, allowed, guest, requirements }) => (
        <details key={action}>
          <summary className="cursor-pointer py-3">
            <span className="font-medium">{t(`action.${action}`)}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {t("member")} <Decision allowed={allowed} />
              {t("guest")} <Decision allowed={guest} />
            </span>
          </summary>
          <ul className="bg-muted mb-3 flex flex-col gap-3 rounded-lg p-3">
            {requirements.map(rule => {
              const audience =
                rule.audience.mode === "roles"
                  ? rule.audience.roleIds.map(role).join(", ") || t("nobody")
                  : t(rule.audience.mode);
              const source =
                rule.source.kind === "scope"
                  ? scope(rule.source.scopeId)
                  : t(rule.source.kind);
              return (
                <li
                  key={`${rule.scopeId}:${rule.action}`}
                  className="flex items-start justify-between gap-2"
                >
                  <div className="flex flex-col gap-1">
                    <p>
                      {t(`action.${rule.action}`)} · {audience}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {t("source", { source })}
                    </p>
                    {rule.matched.length ? (
                      <p className="text-xs">
                        {t("match", {
                          roles: rule.matched.map(role).join(", "),
                        })}
                      </p>
                    ) : null}
                  </div>
                  <Decision allowed={rule.allowed} />
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </section>
  );
};

const StaffAccess = ({
  role,
  staff,
}: {
  role: RoleLabel;
  staff: Decisions["staff"];
}) => {
  const locale = useLocale();
  const t = useTranslations("admin.user.show.inspector");
  const [filter, setFilter] = React.useState("");
  const [all, setAll] = React.useState(false);
  const queryClient = useQueryClient();
  const keys = [
    ...new Set(
      staff.flatMap(group =>
        group.checks.map(
          item => `${item.plugin}:${item.module}:${item.permission}`,
        ),
      ),
    ),
  ];
  const labels = useQuery({
    enabled: keys.length > 0,
    queryKey: ["permission-labels", locale, keys],
    retry: false,
    queryFn: async () =>
      await loadStaffPermissionLabels({ keys, locale, queryClient }),
  });
  const label = staffLabelLookupFrom(labels.data ?? {});
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">{t("staff")}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("filter")}
          className="min-w-40 flex-1"
          type="search"
          value={filter}
          placeholder={t("filter")}
          onChange={event => setFilter(event.currentTarget.value)}
        />
        <Button
          type="button"
          aria-pressed={all}
          size="sm"
          variant={all ? "secondary" : "outline"}
          onClick={() => setAll(value => !value)}
        >
          <EyeSlashIcon aria-hidden weight="duotone" />
          {t("showDenied")}
        </Button>
      </div>
      {staff.map(({ type, checks }) => {
        const matches = checks.flatMap(check => {
          if (!all && !check.allowed) return [];
          const key = `${check.plugin}:${check.module}:${check.permission}`;
          const title = label(key) ?? check.permission.replaceAll("_", " ");
          if (
            !`${key} ${title}`
              .toLowerCase()
              .includes(filter.trim().toLowerCase())
          )
            return [];
          const sources = [
            ...(check.byUser ? [t("direct")] : []),
            ...check.roles.map(role),
          ];
          return [
            <li
              key={key}
              className="flex items-start justify-between gap-3 py-3"
            >
              <div className="flex flex-col gap-1">
                <p className="text-muted-foreground text-xs">
                  {check.plugin} · {check.module}
                </p>
                <p>{title}</p>
                {sources.length ? (
                  <p className="text-muted-foreground text-xs">
                    {t("source", { source: sources.join(", ") })}
                  </p>
                ) : null}
              </div>
              <Decision allowed={check.allowed} />
            </li>,
          ];
        });
        return (
          <div key={type}>
            <h4 className="bg-muted rounded-md px-2 py-1 font-medium">
              {t(type)} · <SlidingNumber value={matches.length} />
            </h4>
            {matches.length ? (
              <ul className="divide-border max-h-96 divide-y overflow-auto pe-1">
                {matches}
              </ul>
            ) : (
              <p className="text-muted-foreground py-3">{t("empty")}</p>
            )}
          </div>
        );
      })}
    </section>
  );
};

const UserPermissionInspector = ({
  adminUserId,
  user,
}: {
  adminUserId: AdminIdentity;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.inspector");
  const locale = useLocale();
  const scopeId = React.useId();
  const [container, setContainer] = React.useState("");
  const id = String(user.id);
  const queryKey = [...adminUserQueryKey({ adminUserId, id }), "inspector"];
  const scopes = useInfiniteQuery({
    queryKey: [...queryKey, "scopes"],
    initialPageParam: 0,
    retry: false,
    gcTime: 0,
    queryFn: async ({ pageParam, signal }) => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/users",
        path: "/{id}/permission-scopes",
        args: { params: { id: Number(id) }, query: { after: pageParam } },
        options: { signal },
      });
      return await readAdminJson(response, "permission scopes");
    },
    getNextPageParam: page => page.next ?? undefined,
  });
  const roles = [user.role, ...user.secondaryRoles];
  const decisions = useQuery({
    queryKey: [...queryKey, container, roles.map(item => item.id)],
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => await fetchDecisions(id, container, signal),
  });
  const role: RoleLabel = roleId => {
    const names = roles.find(item => item.id === roleId)?.name;
    return (
      names?.find(item => item.languageCode === locale)?.name ??
      names?.[0]?.name ??
      `#${roleId}`
    );
  };
  const options = scopes.data?.pages.flatMap(page => page.items) ?? [];
  const scope = (value: string) =>
    options.find(item => String(item.id) === value)?.name ?? `#${value}`;
  const error = scopes.isError || decisions.isError;
  const forbidden = [scopes.error, decisions.error].some(
    reason => isAdminRequestError(reason) && reason.status === 403,
  );
  const refresh = () => {
    void scopes.refetch();
    void decisions.refetch();
  };
  const loading = decisions.isFetching || scopes.isFetching;
  const data = decisions.data;
  return (
    <DetailFrame
      icon={ShieldCheckIcon}
      title={t("title")}
      description={t("description")}
      contentClassName="flex flex-col gap-5 text-sm wrap-anywhere"
      action={
        error ? null : (
          <Button
            variant="outline"
            type="button"
            size="sm"
            isLoading={loading}
            onClick={refresh}
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("refresh")}
          </Button>
        )
      }
    >
      <Field>
        <FieldLabel htmlFor={scopeId}>{t("scope")}</FieldLabel>
        <NativeSelect
          id={scopeId}
          className="w-full"
          value={container}
          onChange={event => setContainer(event.currentTarget.value)}
        >
          <NativeSelectOption value="">{t("global")}</NativeSelectOption>
          {options.map(item => (
            <NativeSelectOption key={item.id} value={item.id}>
              {item.name} · {item.definitionId} #{item.id}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {scopes.hasNextPage ? (
        <Button
          size="sm"
          variant="outline"
          type="button"
          disabled={loading}
          isLoading={scopes.isFetchingNextPage}
          onClick={() => {
            void scopes.fetchNextPage();
          }}
        >
          <PlusIcon aria-hidden />
          {t("more")}
        </Button>
      ) : null}
      {error ? (
        <LoadErrorEmpty
          title={t("load_error.title")}
          description={t(forbidden ? "load_error.denied" : "load_error.desc")}
          icon={<ShieldCheckIcon aria-hidden weight="duotone" />}
          retry={
            forbidden
              ? undefined
              : {
                  label: t("refresh"),
                  isLoading: loading,
                  onClick: refresh,
                  size: "sm",
                }
          }
        />
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {t("roles")}
            {data.roles.map(roleId => (
              <Badge key={roleId} variant="info">
                {role(roleId)}
              </Badge>
            ))}
          </div>
          {data.access.length ? (
            <ContentAccess access={data.access} role={role} scope={scope} />
          ) : null}
          {data.staff.length ? (
            <StaffAccess staff={data.staff} role={role} />
          ) : (
            <p className="text-muted-foreground">{t("restricted")}</p>
          )}
        </>
      ) : (
        <Skeleton className="h-52 w-full" />
      )}
    </DetailFrame>
  );
};

export default UserPermissionInspector;
