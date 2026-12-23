import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import {
  ArrowClockwiseIcon,
  ShieldSlashIcon,
  ShieldWarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SANCTION_TYPES } from "@vitnode/api/lib/moderation/warnings";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { HistoryCollapsible } from "@/components/history-collapsible";
import { RevealPanel } from "@/components/reveal-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";
import { SANCTION_ICONS } from "@/views/moderation/warnings/sanction-icons";

import type { RoleSanctionChange } from "./role-sanction-form";
import type {
  AdminRoleSanction,
  AdminRoleSanctions,
} from "./role-sanctions-query";

import { RoleSanctionForm } from "./role-sanction-form";
import { adminRoleSanctionsQueryOptions } from "./role-sanctions-query";

const useRoleSanctions = (roleId: number) => {
  const adminUserId = useAdminIdentity();

  return useQuery(adminRoleSanctionsQueryOptions({ adminUserId, roleId }));
};

const useSanctionTexts = () => {
  const t = useTranslations("admin.role.sanctions");
  const format = useFormatter();
  const dateOf = (date: Date | string) =>
    format.dateTime(new Date(date), {
      dateStyle: "medium",
      timeStyle: "short",
    });

  return {
    by: (sanction: AdminRoleSanction) => {
      const date = dateOf(sanction.startsAt);

      return sanction.createdBy
        ? t("by", { date, name: sanction.createdBy.name })
        : t("by_unknown", { date });
    },
    ended: (sanction: AdminRoleSanction) => {
      if (sanction.revokedAt) {
        const date = dateOf(sanction.revokedAt);

        return sanction.revokedBy
          ? t("lifted_by", { date, name: sanction.revokedBy.name })
          : t("lifted_on", { date });
      }

      return sanction.endsAt
        ? t("ended_on", { date: dateOf(sanction.endsAt) })
        : null;
    },
    until: (sanction: AdminRoleSanction) =>
      sanction.endsAt
        ? t("until", { date: dateOf(sanction.endsAt) })
        : t("no_end"),
  };
};

const Reason = ({ reason }: { reason: null | string }) =>
  reason ? (
    <p className="bg-muted rounded-md px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-line">
      {reason}
    </p>
  ) : null;

const TypeRow = ({
  blocked,
  isPending,
  onChange,
  sanctions,
  type,
}: {
  blocked: boolean;
  isPending: boolean;
  onChange: (change: null | { id: number }) => void;
  /** The role's active sanctions of this type. */
  sanctions: AdminRoleSanction[];
  type: SanctionType;
}) => {
  const t = useTranslations("admin.role.sanctions");
  const texts = useSanctionTexts();
  const detailsId = React.useId();
  const Icon = SANCTION_ICONS[type];
  const label = t(`types.${type}`);
  const isActive = sanctions.length > 0;

  return (
    <li className="flex flex-col py-3.5">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
            isActive ? "bg-warn/10 text-warn" : "bg-muted",
          )}
        >
          <Icon aria-hidden className="size-4" weight="duotone" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col text-sm">
          <span className="text-foreground font-medium">{label}</span>
          <span className="text-muted-foreground leading-relaxed text-pretty">
            {t(`effects.${type}`)}
          </span>
        </div>
        {isPending ? (
          <Skeleton className="h-7 w-20 rounded-md" />
        ) : blocked || isActive ? null : (
          <Button
            aria-label={t("apply_label", { type: label })}
            onClick={() => {
              onChange(null);
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            <ShieldSlashIcon aria-hidden weight="duotone" />
            {t("apply")}
          </Button>
        )}
      </div>
      <RevealPanel className="overflow-y-clip" id={detailsId} open={isActive}>
        {isActive ? (
          <ul className="flex flex-col gap-3 ps-11 pt-2">
            {sanctions.map(sanction => (
              <li className="flex flex-col gap-2" key={sanction.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="text-muted-foreground flex min-w-0 flex-col text-sm leading-relaxed">
                    <span className="text-foreground font-medium">
                      {texts.until(sanction)}
                    </span>
                    {texts.by(sanction)}
                  </span>
                  {blocked ? null : (
                    <Button
                      aria-label={t("lift_label", { type: label })}
                      onClick={() => {
                        onChange({ id: sanction.id });
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <ShieldSlashIcon aria-hidden weight="duotone" />
                      {t("lift")}
                    </Button>
                  )}
                </div>
                <Reason reason={sanction.reason} />
              </li>
            ))}
          </ul>
        ) : null}
      </RevealPanel>
    </li>
  );
};

const History = ({ sanctions }: { sanctions: AdminRoleSanction[] }) => {
  const t = useTranslations("admin.role.sanctions");
  const texts = useSanctionTexts();

  return (
    <HistoryCollapsible
      className="border-t py-3.5"
      label={t("history", { count: sanctions.length })}
    >
      {sanctions.map(sanction => (
        <li className="flex flex-col gap-1 text-sm" key={sanction.id}>
          <span className="text-foreground font-medium">
            {t(`types.${sanction.type}`)}
          </span>
          <span className="text-muted-foreground leading-relaxed">
            {texts.by(sanction)}
            <br />
            {texts.ended(sanction)}
          </span>
          <Reason reason={sanction.revokeReason ?? sanction.reason} />
        </li>
      ))}
    </HistoryCollapsible>
  );
};

/** How many people the role's restrictions reach, once known. */
export const RoleSanctionsDescription = ({ roleId }: { roleId: number }) => {
  const t = useTranslations("admin.role.sanctions");
  const { data } = useRoleSanctions(roleId);

  return data ? (
    <>{t("section_desc", { count: data.memberCount })}</>
  ) : (
    // A span: the description is a paragraph.
    <span
      aria-hidden
      className="bg-muted inline-block h-4 w-full max-w-md rounded-md align-middle motion-safe:animate-pulse"
    />
  );
};

/**
 * AdminCP → role → Restrictions: every kind with **Apply**, or who applied it,
 * until when and **Lift**, then the ones that are over. Each change is sent on
 * its own, apart from the role form's Save. Needs
 * `admin.roles.can_manage_sanctions`.
 */
export const RoleSanctions = ({ roleId }: { roleId: number }) => {
  const t = useTranslations("admin.role.sanctions");
  const tError = useTranslations("core.global.errors");
  const historyId = React.useId();
  const refreshErrorId = React.useId();
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();
  const query = useRoleSanctions(roleId);
  const [change, setChange] = React.useState<null | RoleSanctionChange>(null);
  const shown = useLastPresent(change);

  if (!query.data && !query.isPending) {
    return (
      <Empty className="md:p-6" role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldWarningIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            size="sm"
            type="button"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {tError("try_again")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const { data } = query;
  const onSaved = (sanctions?: AdminRoleSanctions) => {
    const options = adminRoleSanctionsQueryOptions({ adminUserId, roleId });
    if (sanctions) queryClient.setQueryData(options.queryKey, sanctions);
    else void queryClient.invalidateQueries({ queryKey: options.queryKey });
  };

  return (
    <div aria-busy={query.isPending} className="flex flex-col">
      <RevealPanel
        className="overflow-y-clip"
        id={refreshErrorId}
        open={query.isRefetchError}
      >
        <div className="pt-3.5">
          <Alert variant="warning">
            <AlertTitle>{t("refresh_error.title")}</AlertTitle>
            <AlertDescription>{t("refresh_error.desc")}</AlertDescription>
            <Button
              className="mt-1 self-start"
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden />
              {tError("try_again")}
            </Button>
          </Alert>
        </div>
      </RevealPanel>
      {data?.blocked ? (
        <Alert className="mt-3.5" variant="warning">
          <AlertDescription>{t(`blocked.${data.blocked}`)}</AlertDescription>
        </Alert>
      ) : null}
      <ul className="flex flex-col divide-y">
        {SANCTION_TYPES.map(type => (
          <TypeRow
            blocked={!!data?.blocked}
            isPending={query.isPending}
            key={type}
            onChange={lifted => {
              setChange(
                lifted
                  ? { action: "lift", id: lifted.id, type }
                  : {
                      action: "apply",
                      memberCount: data?.memberCount ?? 0,
                      type,
                    },
              );
            }}
            sanctions={(data?.active ?? []).filter(item => item.type === type)}
            type={type}
          />
        ))}
      </ul>
      {data ? (
        <RevealPanel
          className="overflow-y-clip"
          id={historyId}
          open={data.history.length > 0}
        >
          <History sanctions={data.history} />
        </RevealPanel>
      ) : null}
      <Dialog
        onOpenChange={open => {
          if (!open) setChange(null);
        }}
        open={change !== null}
      >
        <DialogContent framed>
          {shown ? (
            <ModerationDialogCard
              description={
                shown.action === "apply"
                  ? t("confirm.desc", { count: shown.memberCount })
                  : t("lift_confirm.desc")
              }
              icon={SANCTION_ICONS[shown.type]}
              title={
                shown.action === "apply"
                  ? t(`confirm.${shown.type}.title`)
                  : t("lift_confirm.title", {
                      type: t(`types.${shown.type}`),
                    })
              }
            >
              <RoleSanctionForm
                change={shown}
                onSaved={onSaved}
                roleId={roleId}
              />
            </ModerationDialogCard>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
