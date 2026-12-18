import type { UseQueryResult } from "@tanstack/react-query";

import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowClockwiseIcon } from "@/icons/arrow-clockwise";
import { SealCheckIcon } from "@/icons/seal-check";

import type { Membership } from "./memberships-api";

import { SETTINGS_ROW, SettingsGroup } from "../settings-group";
import { MembershipsRequestError } from "./memberships-api";

const RowsSkeleton = ({ rows }: { rows: number }) => (
  <>
    {Array.from({ length: rows }, (_, index) => (
      <li aria-hidden="true" className={SETTINGS_ROW} key={index}>
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-8 w-20" />
      </li>
    ))}
  </>
);

const LoadError = ({ query }: { query: UseQueryResult }) => {
  const t = useTranslations("core.memberships.load_error");
  const forbidden =
    query.error instanceof MembershipsRequestError &&
    query.error.status === 403;

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SealCheckIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      {forbidden ? null : (
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
};

/** "12 Jan 2027 · in 32 days". */
const EndsOn = ({ date }: { date: Date | null | string }) => {
  const t = useTranslations("core.memberships.current");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  if (!date) return <span>{t("no_end")}</span>;
  const value = new Date(date);

  return (
    <span>
      {t("ends", {
        date: format.dateTime(value, { dateStyle: "medium" }),
        relative: format.relativeTime(value, now),
      })}
    </span>
  );
};

const MembershipRow = ({ membership }: { membership: Membership }) => {
  const t = useTranslations("core.memberships.current");

  return (
    <li className={cn(SETTINGS_ROW, "items-start")}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <RoleFormat className="font-medium" role={membership.role} />
          <span className="text-muted-foreground text-xs">
            {t(`sources.${membership.source}`)}
          </span>
        </div>
        <span className="text-sm leading-relaxed">
          <EndsOn date={membership.expiresAt} />
        </span>
        <span className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm leading-relaxed">
          {membership.previousRole ? (
            <>
              {t("then")}
              <RoleFormat role={membership.previousRole} />
            </>
          ) : (
            t("removed")
          )}
        </span>
      </div>
    </li>
  );
};

export const MembershipsList = ({
  query,
}: {
  query: UseQueryResult<Membership[]>;
}) => {
  const t = useTranslations("core.memberships.current");

  if (query.isPending) {
    return (
      <SettingsGroup section="memberships" title={t("title")}>
        <RowsSkeleton rows={2} />
      </SettingsGroup>
    );
  }
  if (query.isError) return <LoadError query={query} />;

  return (
    <SettingsGroup section="memberships" title={t("title")}>
      {query.data.length === 0 ? (
        <li className={cn(SETTINGS_ROW, "text-muted-foreground text-sm")}>
          {t("empty")}
        </li>
      ) : (
        query.data.map(membership => (
          <MembershipRow key={membership.id} membership={membership} />
        ))
      )}
    </SettingsGroup>
  );
};
