import {
  ArrowClockwiseIcon,
  CheckIcon,
  MedalIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
  EmptyDescription,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { definePluginRoute } from "@vitnode/core/routing";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useLocale } from "@vitnode/core/tanstack/i18n";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { type Badge, badgeIcons, MAX_XP, settingsSchema } from "@/contract";
import { manifest } from "@/manifest.gen";

import { BadgeArtwork, label } from "./badge";

const queryKey = [manifest.id, "manage"];
const EditBadge = ({
  badge,
}: {
  badge: Badge & { enabled: boolean; xp: number };
}) => {
  const locale = useLocale();
  const t = useTranslations("@vitnode/achievements.admin.manage");
  const client = useQueryClient();
  const title = label(badge.title, locale);
  return (
    <li className="grid items-start gap-5 py-5 md:grid-cols-2">
      <div className="flex items-start gap-4">
        <div className="bg-muted rounded-xl p-3">
          <BadgeArtwork name={badge.icon} size={32} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-semibold text-balance">{title}</h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {label(badge.description, locale)}
          </p>
          <code className="text-muted-foreground text-sm break-all">
            {badge.id}
          </code>
        </div>
      </div>
      <AutoForm
        aria-label={title}
        formSchema={z.object({
          enabled: settingsSchema.shape.enabled.default(badge.enabled),
          icon: settingsSchema.shape.icon.default(badge.icon),
          xp: settingsSchema.shape.xp.default(badge.xp),
        })}
        fields={[
          {
            id: "enabled",
            component: props => (
              <AutoFormSwitch {...props} label={t("enabled")} tip={t("tip")} />
            ),
          },
          {
            id: "xp",
            component: props => (
              <AutoFormNumber
                {...props}
                label={t("xp")}
                tip={t("xpTip")}
                min={0}
                max={MAX_XP}
                step={1}
                unitLabel="XP"
              />
            ),
          },
          {
            id: "icon",
            component: props => (
              <AutoFormSelect
                {...props}
                label={t("icon")}
                labels={badgeIcons.map(value => ({
                  value,
                  label: t(`icons.${value}`),
                  icon: <BadgeArtwork name={value} size={20} />,
                }))}
              />
            ),
          },
        ]}
        onSubmit={async values => {
          try {
            const res = await fetcher({
              plugin: manifest.id,
              method: "put",
              module: "admin",
              path: "/badges",
              args: { body: { id: badge.id, ...values } },
            });
            if (res.status !== 200) throw new Error("Unable to save badge");
            await client.invalidateQueries({ queryKey: [manifest.id] });
            toast.success(t("saved"), { description: title });
          } catch {
            toast.error(t("failed"), { description: t("failed_desc") });
          }
        }}
        submitButtonProps={{
          children: (
            <>
              <CheckIcon aria-hidden />
              {t("save")}
            </>
          ),
        }}
      />
    </li>
  );
};

export const route = definePluginRoute({
  head: () => ({ robots: "noindex, nofollow" }),
});
const Manage = () => {
  const t = useTranslations("@vitnode/achievements.admin.manage");
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        module: "admin",
        method: "get",
        path: "/badges",
      });
      if (res.status === 403) return null;
      if (!res.ok) throw new Error("Cannot load badges");
      return await res.json();
    },
  });
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 md:p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {t("title")}
        </h1>
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {t("description")}
        </p>
      </header>
      {query.isPending ? (
        <div className="grid gap-4" aria-busy>
          {[1, 2, 3].map(id => (
            <Skeleton key={id} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : query.data ? (
        <ul className="divide-y border-t">
          {query.data.map(b => (
            <EditBadge key={b.id} badge={b} />
          ))}
        </ul>
      ) : (
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MedalIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>{t("load_error")}</EmptyTitle>
            {query.data === null ? (
              <EmptyDescription>{t("denied")}</EmptyDescription>
            ) : (
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <ArrowClockwiseIcon aria-hidden weight="duotone" />
                {t("retry")}
              </Button>
            )}
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
};
export default Manage;
