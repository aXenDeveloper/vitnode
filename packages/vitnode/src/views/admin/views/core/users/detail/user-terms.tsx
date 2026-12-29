import {
  FileTextIcon,
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  ScalesIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useLocale, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { DetailFrame } from "@/views/admin/views/core/shared/detail-frame";
import { formatLegalDay, languageName } from "@/views/legal/format";

import { adminUserTermsQueryOptions } from "./user-terms-query";

type MemberTerms = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof adminUserTermsQueryOptions>["queryFn"]>
  >
>;
type TermsRow = MemberTerms["versions"][number];
/** The rows the card shows: never upcoming or skipped. */
type VisibleRow = TermsRow & {
  state: "accepted" | "not_accepted" | "required";
  status: "archived" | "effective";
};

const isVisible = (row: TermsRow | undefined): row is VisibleRow =>
  !!row &&
  row.status !== "upcoming" &&
  row.state !== "upcoming" &&
  row.state !== "covered";

const STATE_ICON = {
  accepted: { className: FEEDBACK_TONE_TEXT.success, icon: CheckCircleIcon },
  not_accepted: {
    className: "text-muted-foreground",
    icon: lineIcon(CircleDashedIcon),
  },
  required: { className: FEEDBACK_TONE_TEXT.warning, icon: WarningIcon },
} as const;

const STATUS_VARIANT = {
  archived: "outline",
  effective: "success",
} as const;

/**
 * The version in effect, and, when the member has not accepted it, the last
 * version they did accept. Upcoming, older and skipped versions stay out.
 */
const visibleTermsRows = (versions: readonly TermsRow[]): VisibleRow[] => {
  const effective = versions.find(row => row.status === "effective");
  if (!isVisible(effective)) return [];
  if (effective.state === "accepted") return [effective];
  const lastAccepted = versions.find(row => row.state === "accepted");

  return isVisible(lastAccepted) ? [effective, lastAccepted] : [effective];
};

const Standing = ({ standing }: { standing: MemberTerms["standing"] }) => {
  const t = useTranslations("admin.user.show.terms");

  if (standing.status === "required") {
    return (
      <Badge variant="warning">
        <WarningIcon aria-hidden="true" weight="duotone" />
        {t("standing.required", { version: standing.effectiveVersion ?? 0 })}
      </Badge>
    );
  }
  if (standing.status === "cleared") {
    return (
      <Badge variant="success">
        <CheckCircleIcon aria-hidden="true" weight="duotone" />
        {t("standing.cleared")}
      </Badge>
    );
  }

  return null;
};

const VersionRow = ({ row }: { row: VisibleRow }) => {
  const t = useTranslations("admin.user.show.terms");
  const locale = useLocale();
  const { className, icon: Icon } = STATE_ICON[row.state];
  const detail =
    row.state === "accepted" && row.acceptance
      ? t("accepted_detail", {
          date: formatLegalDay(row.acceptance.acceptedAt, locale),
          language: languageName(row.acceptance.languageCode, locale),
        })
      : t(`state.${row.state}`);

  return (
    <li className="flex items-start gap-3 py-2.5">
      <Icon
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", className)}
        weight="duotone"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium tabular-nums">
            {t("version", { version: row.version })}
          </span>
          <Badge variant={STATUS_VARIANT[row.status]}>
            {t(`status.${row.status}`)}
          </Badge>
          {row.action === "require" ? (
            <span className="text-muted-foreground ms-auto shrink-0 text-xs">
              {t("requires_acceptance")}
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            "text-sm leading-relaxed",
            row.state === "required"
              ? FEEDBACK_TONE_TEXT.warning
              : "text-muted-foreground",
          )}
        >
          {detail}
        </p>
      </div>
    </li>
  );
};

/**
 * The member's Terms of Service: whether they are cleared, and for every
 * announced version whether they accepted it (when, in which language and
 * where) or still have to. Needs `legal:can_view_records`.
 */
export const UserTermsCard = ({
  adminUserId,
  userId,
}: {
  adminUserId: AdminIdentity;
  userId: number;
}) => {
  const t = useTranslations("admin.user.show.terms");
  const locale = useLocale();
  const query = useQuery(
    adminUserTermsQueryOptions({ adminUserId, locale, userId }),
  );

  return (
    <DetailFrame
      action={query.data ? <Standing standing={query.data.standing} /> : null}
      icon={ScalesIcon}
      title={t("title")}
    >
      {query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : query.isError ? (
        <div
          className="flex flex-col items-start gap-2 text-sm leading-relaxed"
          role="alert"
        >
          <p className="text-muted-foreground">{t("load_error")}</p>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            size="sm"
            variant="outline"
          >
            <ArrowsClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : visibleTermsRows(query.data.versions).length === 0 ? (
        <EmptyMessage
          illustration="document"
          icon={<FileTextIcon aria-hidden weight="duotone" />}
        >
          {t("empty")}
        </EmptyMessage>
      ) : (
        <ul className="divide-border -my-2.5 flex flex-col divide-y">
          {visibleTermsRows(query.data.versions).map(row => (
            <VersionRow key={row.version} row={row} />
          ))}
        </ul>
      )}
    </DetailFrame>
  );
};
