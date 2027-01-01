import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { ShieldSlashIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { HistoryCollapsible } from "@/components/history-collapsible";
import { RevealPanel } from "@/components/reveal-panel";
import { RoleFormat } from "@/components/role-format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { ModerationDialogCard } from "@/views/moderation/moderation-dialog-card";

import type {
  ModcpInheritedSanction,
  ModcpMemberStanding,
  ModcpSanction,
} from "./warnings-api";

import { SANCTION_ICONS } from "./sanction-icons";
import { LiftSanctionButton } from "./warning-list";

const RestrictMemberForm = React.lazy(async () =>
  import("./restrict-member-form").then(module => ({
    default: module.RestrictMemberForm,
  })),
);

const useDates = () => {
  const format = useFormatter();

  return (date: Date | string) =>
    format.dateTime(new Date(date), {
      dateStyle: "medium",
      timeStyle: "short",
    });
};

const RestrictionRow = ({
  action,
  children,
  endsAt,
  type,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  endsAt: Date | null | string;
  type: SanctionType;
}) => {
  const t = useTranslations("core.moderation.warn.sanctions");
  const dateOf = useDates();
  const Icon = SANCTION_ICONS[type];

  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-3 py-2.5">
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
        <Icon
          aria-hidden="true"
          className="text-destructive mt-0.5 size-4 shrink-0"
          weight="duotone"
        />
        <div className="flex min-w-0 flex-col gap-0.5 text-sm leading-relaxed">
          <p className="text-foreground font-medium text-pretty">
            {t(`types.${type}`)}
            <span className="text-muted-foreground font-normal">
              {" · "}
              {endsAt ? t("until", { date: dateOf(endsAt) }) : t("no_end")}
            </span>
          </p>
          <div className="text-muted-foreground flex flex-col text-pretty break-words">
            {children}
          </div>
        </div>
      </div>
      {action}
    </li>
  );
};

const AccountSource = ({ sanction }: { sanction: ModcpSanction }) => {
  const t = useTranslations("core.moderation.warn.sanctions");
  const dateOf = useDates();
  const date = dateOf(sanction.startsAt);

  return (
    <>
      <span>
        {sanction.threshold
          ? `${t("from_threshold", { points: sanction.threshold.points })}. `
          : null}
        {sanction.createdBy
          ? t("by", { date, name: sanction.createdBy.name })
          : t("by_unknown", { date })}
      </span>
      {sanction.reason ? (
        <span>{t("reason_label", { reason: sanction.reason })}</span>
      ) : null}
    </>
  );
};

const InheritedRow = ({ sanction }: { sanction: ModcpInheritedSanction }) => {
  const t = useTranslations("core.moderation.warn.sanctions");

  return (
    <RestrictionRow endsAt={sanction.endsAt} type={sanction.type}>
      <span className="flex items-start gap-1.5">
        <UsersThreeIcon
          aria-hidden="true"
          className="mt-1 size-3.5 shrink-0"
          weight="duotone"
        />
        <span>
          {t.rich("from_role", {
            role: () => (
              <RoleFormat
                className="text-foreground"
                role={{ ...sanction.role, color: null }}
              />
            ),
          })}
        </span>
      </span>
    </RestrictionRow>
  );
};

const History = ({ sanctions }: { sanctions: ModcpSanction[] }) => {
  const t = useTranslations("core.moderation.warn.sanctions");
  const dateOf = useDates();
  const endOf = (sanction: ModcpSanction) => {
    if (sanction.revokedAt) {
      const date = dateOf(sanction.revokedAt);

      return sanction.revokedBy
        ? t("lifted_by", { date, name: sanction.revokedBy.name })
        : t("lifted_on", { date });
    }

    return sanction.endsAt
      ? t("ended_on", { date: dateOf(sanction.endsAt) })
      : null;
  };

  return (
    <HistoryCollapsible label={t("history", { count: sanctions.length })}>
      {sanctions.map(sanction => (
        <li
          className="flex flex-col gap-0.5 text-sm leading-relaxed"
          key={sanction.id}
        >
          <span className="text-foreground font-medium">
            {t(`types.${sanction.type}`)}
          </span>
          <span className="text-muted-foreground flex flex-col break-words">
            <AccountSource sanction={sanction} />
            <span>{endOf(sanction)}</span>
            {sanction.revokeReason ? (
              <span>
                {t("reason_label", { reason: sanction.revokeReason })}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </HistoryCollapsible>
  );
};

/**
 * What restricts a member now - on their account, each with **Lift**, and
 * through their roles, read-only - and what did before. Nothing without
 * `can_view_sanctions`.
 */
export const MemberRestrictions = ({
  standing,
}: {
  standing: ModcpMemberStanding;
}) => {
  const id = React.useId();
  const t = useTranslations("core.moderation.warn.sanctions");
  if (!standing.sanctions) return null;

  const active = standing.sanctions.filter(sanction => sanction.active);
  const inherited = standing.inherited ?? [];
  const ended = standing.sanctions.filter(sanction => !sanction.active);

  return (
    <>
      <RevealPanel
        className="overflow-y-clip"
        id={id}
        open={active.length + inherited.length > 0}
      >
        {active.length + inherited.length > 0 ? (
          <section aria-label={t("title")}>
            <ul className="bg-destructive/5 border-destructive/20 divide-destructive/15 flex flex-col divide-y rounded-lg border">
              {active.map(sanction => (
                <RestrictionRow
                  action={
                    standing.permissions.sanction ? (
                      <LiftSanctionButton sanction={sanction} />
                    ) : null
                  }
                  endsAt={sanction.endsAt}
                  key={`account-${sanction.id}`}
                  type={sanction.type}
                >
                  <AccountSource sanction={sanction} />
                </RestrictionRow>
              ))}
              {inherited.map(sanction => (
                <InheritedRow key={`role-${sanction.id}`} sanction={sanction} />
              ))}
            </ul>
          </section>
        ) : null}
      </RevealPanel>
      {ended.length > 0 ? <History sanctions={ended} /> : null}
    </>
  );
};

/** Opens the form that restricts the member. Nothing for a protected one. */
export const RestrictMemberButton = ({
  standing,
}: {
  standing: ModcpMemberStanding;
}) => {
  const t = useTranslations("core.moderation.warn.sanctions.apply");
  const [open, setOpen] = React.useState(false);
  const mounted = useLastPresent(open ? standing.user : null);
  if (!standing.permissions.sanction) return null;

  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
        size="sm"
        variant="outline"
      >
        <ShieldSlashIcon aria-hidden="true" weight="duotone" />
        {t("button")}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent framed>
          <ModerationDialogCard
            description={t("desc")}
            icon={ShieldSlashIcon}
            title={t("title", { name: standing.user.name })}
          >
            <React.Suspense
              fallback={<FormFieldsPendingSkeleton footer="plain" />}
            >
              {mounted ? <RestrictMemberForm user={mounted} /> : null}
            </React.Suspense>
          </ModerationDialogCard>
        </DialogContent>
      </Dialog>
    </>
  );
};
