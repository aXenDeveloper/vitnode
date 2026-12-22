import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { AccountHoldReason } from "@vitnode/api/lib/shared/account-holds";

import {
  ArrowClockwiseIcon,
  CaretRightIcon,
  IdentificationCardIcon,
  LockKeyIcon,
  LockKeyOpenIcon,
  ShieldWarningIcon,
  SuitcaseIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ACCOUNT_HOLD_REASONS } from "@vitnode/api/lib/shared/account-holds";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { RevealPanel } from "@/components/reveal-panel";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogCancel, DialogContent } from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_USERS_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";
import { AuthCard } from "@/views/auth/auth-card";
import { AuthDialogHeader } from "@/views/auth/auth-dialog-header";

import type { AdminUserHold } from "./user-holds-query";
import type { AdminUserDetail } from "./user-query";

import {
  adminUserHoldsQueryOptions,
  holdErrorKey,
  releaseAdminUserHold,
} from "./user-holds-query";
import { DetailFrame } from "./user-profile-cards";

const UserHoldForm = React.lazy(async () =>
  import("./user-hold-form").then(module => ({
    default: module.UserHoldForm,
  })),
);

const REASON_ICONS: Record<AccountHoldReason, PhosphorIcon> = {
  administrative: SuitcaseIcon,
  identity_review: IdentificationCardIcon,
  security: ShieldWarningIcon,
};

const useHoldTexts = () => {
  const t = useTranslations("admin.user.show.security.holds");
  const format = useFormatter();
  const dateOf = (date: Date | string) =>
    format.dateTime(new Date(date), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const partyOf = ({ source, user }: AdminUserHold["placedBy"]) =>
    user?.name ?? t(source === "system" ? "by_system" : "by_former_staff");

  return {
    placed: (hold: AdminUserHold) =>
      t("placed_by", {
        date: dateOf(hold.createdAt),
        name: partyOf(hold.placedBy),
      }),
    ended: (hold: AdminUserHold) => {
      if (hold.releasedAt && hold.releasedBy) {
        return t("released_by", {
          date: dateOf(hold.releasedAt),
          name: partyOf(hold.releasedBy),
        });
      }

      return hold.expiresAt
        ? t("expired", { date: dateOf(hold.expiresAt) })
        : null;
    },
    until: (hold: AdminUserHold) =>
      hold.expiresAt
        ? t("until", { date: dateOf(hold.expiresAt) })
        : t("until_released"),
  };
};

const ReleaseHoldDialog = ({
  hold,
  onOpenChange,
  onSaved,
  open,
  others,
  user,
}: {
  hold: AdminUserHold;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
  open: boolean;
  /** Holds that stay active after this one. */
  others: number;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.holds");

  return (
    <ConfirmActionAlertDialog
      description={
        others > 0
          ? t("release_desc_others", { count: others, name: user.name })
          : t("release_desc", { name: user.name })
      }
      icon={<LockKeyOpenIcon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={async ({ onClose }) => {
        const result = await releaseAdminUserHold(user.id, hold.id);
        if ("error" in result) {
          if (isAdminConfirmationCancelled(result.error)) return;
          toast.error(t("release_failed"), {
            description: t(`errors.${holdErrorKey(result.error.message)}`),
          });
          // Released or expired meanwhile: show what is true now.
          if (result.error.status === 409) {
            onClose();
            await onSaved();
          }

          return;
        }
        onClose();
        await onSaved();
        toast.success(t("released"), {
          description:
            others > 0
              ? t("released_desc_others", { count: others, name: user.name })
              : t("released_desc", { name: user.name }),
        });
      }}
      open={open}
      submitVariant="default"
      textSubmit={t("release_submit")}
      title={t(`reasons.${hold.reason}.release_title`)}
    />
  );
};

const PlaceHoldDialog = ({
  onOpenChange,
  onSaved,
  open,
  reason,
  user,
}: {
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
  open: boolean;
  reason: AccountHoldReason;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.holds");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent framed>
        <AuthCard
          footer={<DialogCancel />}
          form={
            <>
              <AuthDialogHeader
                description={t("place_desc", { name: user.name })}
                icon={REASON_ICONS[reason]}
                title={t(`reasons.${reason}.place_title`)}
              />
              <React.Suspense fallback={<FormFieldsPendingSkeleton />}>
                <UserHoldForm onSaved={onSaved} reason={reason} user={user} />
              </React.Suspense>
            </>
          }
        />
      </DialogContent>
    </Dialog>
  );
};

const HoldNote = ({ note }: { note: null | string }) =>
  note ? (
    <p className="bg-muted rounded-md px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-line">
      {note}
    </p>
  ) : null;

const HoldReasonRow = ({
  canManage,
  hold,
  isPending,
  onSaved,
  others,
  reason,
  user,
}: {
  canManage: boolean;
  /** The active hold with this reason, if any. */
  hold: AdminUserHold | undefined;
  isPending: boolean;
  onSaved: () => Promise<void>;
  /** Active holds with another reason. */
  others: number;
  reason: AccountHoldReason;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.holds");
  const texts = useHoldTexts();
  const detailsId = React.useId();
  const [isPlacing, setIsPlacing] = React.useState(false);
  const [isReleasing, setIsReleasing] = React.useState(false);
  // Kept after the release, so the dialog can finish closing.
  const [releasing, setReleasing] = React.useState<AdminUserHold | null>(null);
  const Icon = REASON_ICONS[reason];
  const label = t(`reasons.${reason}.label`);
  const action = hold ? "release" : "place";

  return (
    <li className="flex flex-col px-4 py-3">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
            hold ? "bg-warn/10 text-warn" : "bg-muted",
          )}
        >
          <Icon aria-hidden className="size-4" weight="duotone" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col text-sm">
          <span className="text-foreground font-medium">{label}</span>
          <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {hold ? texts.placed(hold) : t(`reasons.${reason}.desc`)}
          </span>
        </div>
        {!canManage ? null : isPending ? (
          <Skeleton className="h-6 w-23 rounded-md" />
        ) : (
          <Button
            aria-label={t(`${action}_label`, { reason: label })}
            onClick={() => {
              if (hold) {
                setReleasing(hold);
                setIsReleasing(true);
              } else {
                setIsPlacing(true);
              }
            }}
            size="xs"
            variant="outline"
          >
            <ActionSwapIcon value={action}>
              {hold ? (
                <LockKeyOpenIcon weight="duotone" />
              ) : (
                <LockKeyIcon weight="duotone" />
              )}
            </ActionSwapIcon>
            <ActionSwapText value={action}>{t(action)}</ActionSwapText>
          </Button>
        )}
      </div>
      <RevealPanel
        className="overflow-y-clip"
        id={detailsId}
        open={hold !== undefined}
      >
        {hold ? (
          <div className="flex flex-col gap-2 ps-11">
            <span className="text-muted-foreground text-xs leading-relaxed">
              {texts.until(hold)}
            </span>
            <HoldNote note={hold.note} />
          </div>
        ) : null}
      </RevealPanel>
      {canManage ? (
        <PlaceHoldDialog
          onOpenChange={setIsPlacing}
          onSaved={onSaved}
          open={isPlacing}
          reason={reason}
          user={user}
        />
      ) : null}
      {releasing ? (
        <ReleaseHoldDialog
          hold={releasing}
          onOpenChange={setIsReleasing}
          onSaved={onSaved}
          open={isReleasing}
          others={others}
          user={user}
        />
      ) : null}
    </li>
  );
};

const HoldHistory = ({ holds }: { holds: AdminUserHold[] }) => {
  const t = useTranslations("admin.user.show.security.holds");
  const texts = useHoldTexts();

  return (
    <Collapsible className="border-t px-4 py-3">
      <CollapsibleTrigger className="group/history text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative flex items-center gap-1 rounded-md text-sm outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:ring-3">
        <CaretRightIcon
          aria-hidden="true"
          className="size-3.5 transition-transform duration-200 group-data-panel-open/history:rotate-90 motion-reduce:transition-none"
        />
        {t("history", { count: holds.length })}
      </CollapsibleTrigger>
      <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <ul className="flex flex-col gap-3 pt-3">
          {holds.map(hold => (
            <li className="flex flex-col gap-1 text-sm" key={hold.id}>
              <span className="text-foreground font-medium">
                {t(`reasons.${hold.reason}.label`)}
              </span>
              <span className="text-muted-foreground text-xs leading-relaxed">
                {texts.placed(hold)}
                <br />
                {texts.ended(hold)}
              </span>
              <HoldNote note={hold.note} />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
};

/**
 * AdminCP → user → Security: every hold reason with **Place hold** or
 * **Release** beside it, who placed the active ones and why, and the ended
 * ones. Needs `admin.users.can_manage_holds` to load at all.
 */
export const UserHoldsCard = ({
  adminUserId,
  canManage,
  user,
}: {
  adminUserId: AdminIdentity;
  /** `false` for a staff account the admin may not edit: shown, not changed. */
  canManage: boolean;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.holds");
  const tError = useTranslations("core.global.errors");
  const historyId = React.useId();
  const refreshErrorId = React.useId();
  const queryClient = useQueryClient();
  const query = useQuery(
    adminUserHoldsQueryOptions({ adminUserId, userId: user.id }),
  );
  // The hold also ended their sessions and shows on the user and in the list.
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminScopedQueryKey(ADMIN_USERS_SCREEN, adminUserId),
    });
  };
  const active = query.data?.active ?? [];
  const isHeld = query.data ? active.length > 0 : user.isHeld;

  return (
    <DetailFrame
      action={
        <Badge variant={isHeld ? "warning" : "secondary"}>
          {isHeld ? (
            <LockKeyIcon aria-hidden weight="duotone" />
          ) : (
            <LockKeyOpenIcon aria-hidden weight="duotone" />
          )}
          {isHeld ? t("on_hold") : t("none")}
        </Badge>
      }
      contentClassName="p-0"
      icon={LockKeyIcon}
      title={t("title")}
    >
      {query.data || query.isPending ? (
        <>
          <RevealPanel
            className="overflow-y-clip"
            id={refreshErrorId}
            open={query.isRefetchError}
          >
            <div className="border-b px-4 py-3">
              <Alert variant="warning">
                <AlertTitle>{t("refresh_error.title")}</AlertTitle>
                <AlertDescription>{t("refresh_error.desc")}</AlertDescription>
                <Button
                  className="mt-1 self-start"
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
              </Alert>
            </div>
          </RevealPanel>
          <ul aria-busy={query.isPending} className="flex flex-col divide-y">
            {ACCOUNT_HOLD_REASONS.map(reason => {
              const hold = active.find(item => item.reason === reason);

              return (
                <HoldReasonRow
                  canManage={canManage && adminUserId !== user.id}
                  hold={hold}
                  isPending={query.isPending}
                  key={reason}
                  onSaved={refresh}
                  others={active.length - (hold ? 1 : 0)}
                  reason={reason}
                  user={user}
                />
              );
            })}
          </ul>
          {/* Mounted with the data, so only a later first entry unfolds. */}
          {query.data ? (
            <RevealPanel
              className="overflow-y-clip"
              id={historyId}
              open={query.data.history.length > 0}
            >
              <HoldHistory holds={query.data.history} />
            </RevealPanel>
          ) : null}
        </>
      ) : (
        <Empty className="md:p-6" role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LockKeyIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>{t("load_error.title")}</EmptyTitle>
            <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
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
          </EmptyContent>
        </Empty>
      )}
    </DetailFrame>
  );
};
