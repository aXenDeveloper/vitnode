import type { UseQueryResult } from "@tanstack/react-query";

import { SealCheckIcon } from "@phosphor-icons/react/ssr";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { SubscriptionList } from "@/components/ui/subscription-list";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type { Membership } from "./memberships-api";

import { SettingsGroup } from "../settings-group";
import { MembershipsRequestError } from "./memberships-api";

const RowsSkeleton = ({ rows }: { rows: number }) => (
  <div aria-hidden="true" className="divide-y">
    {Array.from({ length: rows }, (_, index) => (
      <div className="flex flex-col gap-3 py-4" key={index}>
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-5 w-20" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-5.75 w-48" />
      </div>
    ))}
  </div>
);

const LoadError = ({ query }: { query: UseQueryResult }) => {
  const t = useTranslations("core.memberships.load_error");
  const forbidden =
    query.error instanceof MembershipsRequestError &&
    query.error.status === 403;

  return (
    <LoadErrorEmpty
      className="border"
      description={t("desc")}
      icon={<SealCheckIcon aria-hidden="true" weight="duotone" />}
      retry={
        forbidden
          ? undefined
          : {
              isLoading: query.isFetching,
              label: t("retry"),
              onClick: () => void query.refetch(),
              size: "sm",
            }
      }
      title={t("title")}
    />
  );
};

export const MembershipsList = ({
  query,
}: {
  query: UseQueryResult<Membership[]>;
}) => {
  const t = useTranslations("core.memberships.current");

  const loadError = useTranslations("core.memberships.load_error");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  if (query.isPending) {
    return (
      <SettingsGroup list={false} section="memberships" title={t("title")}>
        <RowsSkeleton rows={2} />
      </SettingsGroup>
    );
  }
  if (
    query.isLoadingError ||
    (query.error instanceof MembershipsRequestError &&
      query.error.status === 403)
  ) {
    return <LoadError query={query} />;
  }

  return (
    <>
      {query.isRefetchError && (
        <Alert variant="warning">
          <AlertTitle>{loadError("title")}</AlertTitle>
        </Alert>
      )}
      <SettingsGroup list={false} section="memberships" title={t("title")}>
        <SubscriptionList
          empty={t("empty")}
          now={now}
          items={query.data.map(membership => {
            const end = membership.expiresAt
              ? new Date(membership.expiresAt)
              : null;

            return {
              id: membership.id,
              name: <RoleFormat role={membership.role} />,
              badge: t(`sources.${membership.source}`),
              startsAt: membership.startsAt,
              endsAt: end,
              schedule: end
                ? t("ends", {
                    date: format.dateTime(end, { dateStyle: "medium" }),
                    relative: format.relativeTime(end, now),
                  })
                : t("no_end"),
              outcome: membership.previousRole ? (
                <>
                  {t("then")}
                  <RoleFormat role={membership.previousRole} />
                </>
              ) : (
                t("removed")
              ),
            };
          })}
        />
      </SettingsGroup>
    </>
  );
};
