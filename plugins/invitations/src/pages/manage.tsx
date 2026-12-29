import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  EnvelopeSimpleOpenIcon,
  LinkBreakIcon,
  LinkSimpleIcon,
  PlusIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  useQuery,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import {
  Empty,
  EmptyTitle,
  EmptyHeader,
  EmptyDescription,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { definePluginRoute } from "@vitnode/core/routing";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { useState } from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

const ROOT = [manifest.id, "admin", "links"] as const;

const load = async (before?: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: "admin",
    method: "get",
    path: "/links",
    args: { query: { before } },
  });
  if (!response.ok) throw new Error(String(response.status));
  return await response.json();
};

type Listing = Awaited<ReturnType<typeof load>>;

const CreateInvitation = ({
  data,
  created,
}: {
  data: Listing;
  created: (id: number, token: string | null) => void;
}) => {
  const t = useTranslations("@vitnode/invitations.admin.manage");
  const locale = useLocale();
  const labels = [
    { value: "", label: t("none") },
    ...data.roles.map(role => ({
      value: String(role.id),
      label:
        role.names.find(name => name.languageCode === locale)?.name ??
        role.names[0]?.name ??
        "#" + String(role.id),
    })),
  ];
  const schema = z.object({
    email: z.union([z.email().max(254), z.literal("")]).optional(),
    maxUses: z.number().int().min(1).max(1000).default(1),
    days: z.number().int().min(1).max(90).default(7),
    role: z.enum(labels.map(label => label.value)).default(""),
  });

  return (
    <AutoForm
      formSchema={schema}
      fields={[
        {
          id: "email",
          hidden: () => !data.emailEnabled,
          component: props => (
            <AutoFormInput
              {...props}
              type="email"
              autoComplete="off"
              label={t("email")}
              tip={t("email_tip")}
            />
          ),
        },
        {
          id: "maxUses",
          component: props => (
            <AutoFormNumber {...props} min={1} max={1000} label={t("uses")} />
          ),
        },
        {
          id: "days",
          component: props => (
            <AutoFormNumber
              {...props}
              min={1}
              max={90}
              label={t("days")}
              unitLabel={t("unit")}
            />
          ),
        },
        {
          id: "role",
          hidden: () => !data.roles.length,
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("role")}
              tip={t("role_tip")}
              labels={labels}
            />
          ),
        },
      ]}
      onSubmit={async (values, form) => {
        if (values.email && values.maxUses !== 1) {
          toast.error(t("failed"), { description: t("single") });
          return;
        }
        try {
          const response = await fetcher({
            plugin: manifest.id,
            module: "admin",
            method: "post",
            path: "/links",
            args: {
              body: {
                email: values.email === "" ? undefined : values.email,
                days: values.days,
                maxUses: values.maxUses,
                roleId: values.role ? Number(values.role) : null,
              },
            },
          });
          if (!response.ok) {
            toast.error(t("failed"), {
              description: t(response.status === 503 ? "delivery" : "error"),
            });
            return;
          }
          const { id, token } = await response.json();
          form.reset();
          created(id, token);
          toast.success(t("created"), {
            description: t(token ? "copy" : "sent"),
          });
        } catch {
          toast.error(t("failed"), { description: t("error") });
        }
      }}
      submitButtonProps={{
        children: (
          <>
            <PlusIcon aria-hidden />
            {t("generate")}
          </>
        ),
      }}
    />
  );
};

const Revoke = ({ id, after }: { id: number; after: () => void }) => {
  const t = useTranslations("@vitnode/invitations.admin.manage");
  return (
    <ConfirmActionAlertDialog
      title={t("confirm", { id })}
      description={t("consequence")}
      textSubmit={t("revoke")}
      onSubmit={async ({ onClose }) => {
        try {
          const response = await fetcher({
            plugin: manifest.id,
            module: "admin",
            method: "delete",
            path: "/links/{id}",
            args: { params: { id } },
          });
          if (!response.ok) throw new Error("Invitation update refused");
          after();
          onClose();
          toast.success(t("revoked"), { description: t("ref", { id }) });
        } catch {
          toast.error(t("failed"), { description: t("error") });
        }
      }}
    >
      <Button size="sm" variant="outline">
        <LinkBreakIcon aria-hidden weight="duotone" />
        {t("revoke")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

const ManageInvitations = () => {
  const t = useTranslations("@vitnode/invitations.admin.manage");
  const permission = useAdminPermission({
    plugin: manifest.id,
    module: "invitations",
    permission: "can_manage",
  });
  const queryClient = useQueryClient();
  const format = useFormatter();
  const [created, setCreated] = useState<{ id: number; href: string }>();
  const [cursors, setCursors] = useState<number[]>([]);
  const before = cursors.at(-1);
  const list = useQuery({
    queryKey: [...ROOT, before],
    queryFn: async () => await load(before),
    enabled: permission,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ROOT });
  };
  const denied = !permission || list.error?.message === "403";
  const { data } = list;
  if (denied || (!data && list.isError))
    return (
      <Empty role="alert">
        <EmptyHeader>
          <WarningCircleIcon aria-hidden weight="duotone" className="size-8" />
          <EmptyTitle>{t("load_error")}</EmptyTitle>
          <EmptyDescription>{t(denied ? "denied" : "error")}</EmptyDescription>
        </EmptyHeader>
        {!denied && (
          <Button
            isLoading={list.isFetching}
            onClick={() => void list.refetch()}
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        )}
      </Empty>
    );
  if (!data)
    return (
      <div className="grid gap-5 p-4 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-96" />
      </div>
    );
  const next = data.next;
  return (
    <div className="@container flex flex-col gap-5 p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-balance">{t("title")}</h1>
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {t("intro")}
        </p>
      </header>
      {list.isError && (
        <div role="alert" className="text-warn">
          {t("load_error")}{" "}
          <Button
            onClick={() => void list.refetch()}
            isLoading={list.isFetching}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        </div>
      )}
      <div className="grid min-w-0 items-start gap-5 @3xl:grid-cols-5">
        <Card className="@3xl:col-span-2">
          <CardHeader>
            <CardTitle render={<h2 />}>{t("create")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {created && (
              <div
                role="status"
                className="bg-muted flex flex-col gap-3 rounded-lg p-3"
              >
                <p className="font-medium">{t("copy")}</p>
                <code
                  className="text-sm wrap-anywhere select-all"
                  translate="no"
                >
                  {created.href}
                </code>
                <CopyButton content={created.href}>
                  {t("copy_action")}
                </CopyButton>
              </div>
            )}
            {!data.emailEnabled && (
              <p className="text-muted-foreground leading-relaxed">
                {t("email_off")}
              </p>
            )}
            <CreateInvitation
              data={data}
              created={(id, token) => {
                setCreated(
                  token
                    ? {
                        id,
                        href: new URL(
                          "/invite#" + token,
                          window.location.origin,
                        ).href,
                      }
                    : undefined,
                );
                setCursors([]);
                refresh();
              }}
            />
          </CardContent>
        </Card>
        <Card className="@3xl:col-span-3" aria-busy={list.isFetching}>
          <CardHeader>
            <CardTitle render={<h2 />}>{t("history")}</CardTitle>
          </CardHeader>
          <CardPanel>
            {data.items.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{t("empty")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="divide-y">
                {data.items.map(item => {
                  const Icon = item.targeted
                    ? EnvelopeSimpleOpenIcon
                    : LinkSimpleIcon;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-4"
                    >
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Icon
                            aria-hidden
                            weight="duotone"
                            className="size-5"
                          />
                          <span className="font-medium">
                            {t(item.targeted ? "targeted" : "shared")} #
                            {item.id}
                          </span>
                          <Badge variant="outline">
                            {t(`status.${item.status}`)}
                          </Badge>
                        </div>
                        <span>
                          {t("count", { used: item.uses, total: item.maxUses })}
                          {item.roleId !== null &&
                            " · " + t("role") + " #" + String(item.roleId)}
                        </span>
                        <span className="text-muted-foreground">
                          {t("expires", {
                            date: format.dateTime(new Date(item.expiresAt), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }),
                          })}
                        </span>
                      </div>
                      {item.status === "open" && (
                        <Revoke
                          id={item.id}
                          after={() => {
                            if (created?.id === item.id) setCreated(undefined);
                            refresh();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {(before !== undefined || next !== null) && (
              <div className="flex flex-wrap justify-between gap-2 border-t p-3">
                <Button
                  disabled={!before || list.isFetching}
                  variant="outline"
                  onClick={() => setCursors(cursors.slice(0, -1))}
                >
                  <ArrowLeftIcon aria-hidden />
                  {t("previous")}
                </Button>
                <Button
                  disabled={next === null || list.isFetching}
                  variant="outline"
                  onClick={() => {
                    if (next !== null) setCursors([...cursors, next]);
                  }}
                >
                  <ArrowRightIcon aria-hidden />
                  {t("next")}
                </Button>
              </div>
            )}
          </CardPanel>
        </Card>
      </div>
    </div>
  );
};

const BreadcrumbLabel = () => {
  const t = useTranslations("@vitnode/invitations.admin.manage");
  return <span>{t("title")}</span>;
};

const Breadcrumb = () => (
  <RouteMessages namespaces={["@vitnode/invitations.admin.manage"]}>
    <BreadcrumbLabel />
  </RouteMessages>
);

export const route = definePluginRoute({
  breadcrumb: Breadcrumb,
  head: () => ({ robots: "noindex, nofollow" }),
});
export default ManageInvitations;
