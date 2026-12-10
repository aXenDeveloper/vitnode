import type { UseQueryResult } from "@tanstack/react-query";

import { cn } from "cn";
import {
  BadgeCheckIcon,
  CalendarPlusIcon,
  RotateCwIcon,
  ShoppingCartIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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

import type {
  Membership,
  RolePurchaseState,
  RoleStore,
  RoleStoreBlock,
  RoleStorePackage,
} from "./memberships-api";

import { SETTINGS_ROW, SettingsGroup } from "../settings-group";
import { MembershipsRequestError, startRoleCheckout } from "./memberships-api";

/** Checkout errors with a message of their own; anything else is generic. */
const CHECKOUT_ERRORS = [
  "already_has_role",
  "extend_disabled",
  "not_allowed",
  "package_not_found",
  "payment_in_progress",
  "payment_processing",
  "payments_not_configured",
  "primary_grant_active",
  "provider_unavailable",
] as const;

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
          <BadgeCheckIcon aria-hidden="true" />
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
            <RotateCwIcon aria-hidden="true" />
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
      <SettingsGroup title={t("title")}>
        <RowsSkeleton rows={2} />
      </SettingsGroup>
    );
  }
  if (query.isError) return <LoadError query={query} />;

  return (
    <SettingsGroup title={t("title")}>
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

const PackageRow = ({ pkg }: { pkg: RoleStorePackage }) => {
  const t = useTranslations("core.memberships.store");
  const format = useFormatter();
  const [isPending, startTransition] = React.useTransition();
  const blockText = (block: RoleStoreBlock) => t(`blocks.${block}`);

  const onBuy = () => {
    startTransition(async () => {
      const result = await startRoleCheckout(pkg.id);
      if ("redirectUrl" in result) {
        window.location.assign(result.redirectUrl);

        return;
      }
      const key =
        CHECKOUT_ERRORS.find(code => code === result.error.code) ?? "generic";
      toast.error(t("errors.title"), {
        description: t(`errors.${key}`),
      });
    });
  };

  return (
    <li className={cn(SETTINGS_ROW, "flex-wrap items-start sm:flex-nowrap")}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <RoleFormat className="font-medium" role={pkg.role} />
          <span className="text-muted-foreground text-sm">
            {t("days", { days: pkg.durationDays })}
          </span>
        </div>
        <span className="text-sm font-medium tabular-nums">
          {format.number(pkg.amount / 100, {
            currency: pkg.currency.toUpperCase(),
            style: "currency",
          })}
        </span>
        {pkg.description ? (
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {pkg.description}
          </p>
        ) : null}
        {pkg.block ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {blockText(pkg.block)}
          </p>
        ) : null}
      </div>
      <Button
        disabled={pkg.block !== null}
        disabledTooltip={pkg.block ? blockText(pkg.block) : undefined}
        isLoading={isPending}
        onClick={onBuy}
        size="sm"
      >
        {pkg.extends ? (
          <CalendarPlusIcon aria-hidden="true" />
        ) : (
          <ShoppingCartIcon aria-hidden="true" />
        )}
        {pkg.extends ? t("extend") : t("buy")}
      </Button>
    </li>
  );
};

/** What is on sale; nothing at all while the site takes no payments. */
export const RoleStoreList = ({
  query,
}: {
  query: UseQueryResult<RoleStore>;
}) => {
  const t = useTranslations("core.memberships.store");

  if (query.isPending) {
    return (
      <SettingsGroup description={t("desc")} title={t("title")}>
        <RowsSkeleton rows={2} />
      </SettingsGroup>
    );
  }
  if (query.isError) return <LoadError query={query} />;
  if (!query.data.available) return null;

  return (
    <SettingsGroup description={t("desc")} title={t("title")}>
      {query.data.packages.length === 0 ? (
        <li className={cn(SETTINGS_ROW, "text-muted-foreground text-sm")}>
          {t("empty")}
        </li>
      ) : (
        query.data.packages.map(pkg => <PackageRow key={pkg.id} pkg={pkg} />)
      )}
    </SettingsGroup>
  );
};

/** The state of a purchase the provider just sent the member back from. */
export const PurchaseStatusAlert = ({
  purchase,
}: {
  purchase: RolePurchaseState | undefined;
}) => {
  const t = useTranslations("core.memberships.purchase");
  const state = !purchase
    ? "processing"
    : purchase.fulfilled
      ? "paid"
      : purchase.status === "failed" || purchase.status === "expired"
        ? purchase.status
        : "processing";

  return (
    <Alert
      variant={
        state === "paid"
          ? "success"
          : state === "processing"
            ? "info"
            : "warning"
      }
    >
      <AlertTitle>{t(`${state}.title`)}</AlertTitle>
      <AlertDescription className="leading-relaxed">
        {t(`${state}.desc`)}
      </AlertDescription>
    </Alert>
  );
};
