import {
  ArrowClockwiseIcon,
  StorefrontIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { toast } from "sonner";
import { useTranslations, useLocale } from "use-intl";

import { manifest } from "../manifest.gen";

export const plugin = manifest.id;
export const useText = () => useTranslations("@vitnode/marketplace.ui");

export const adminKey = ["vitnode", "admin", plugin] as const;
export class RequestFailure extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Marketplace request failed");
    this.status = status;
  }
}

export const useSave = () => {
  const client = useQueryClient();
  const t = useText();
  return async (
    write: Promise<{ ok: boolean; status: number }>,
    title: string,
    description: string,
    close?: () => void,
  ) => {
    const result = await write.catch(() => null);
    if (!result?.ok) {
      const status = result?.status;
      toast.error(t("failure"), {
        description: t(
          status === 409
            ? "conflict"
            : status === 401 || status === 403
              ? "denied"
              : status === 400 || status === 413
                ? "check_fields"
                : "load_error.desc",
        ),
      });
      return;
    }
    close?.();
    toast.success(title, { description });
    await Promise.all(
      [[plugin], adminKey, ["@vitnode/commerce"], ["@vitnode/downloads"]].map(
        async queryKey => await client.invalidateQueries({ queryKey }),
      ),
    );
  };
};

export const Placeholder = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) => (
  <Empty className="rounded-xl border">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <StorefrontIcon aria-hidden weight="duotone" />
      </EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
    </EmptyHeader>
    {children}
  </Empty>
);

interface State<T> {
  data: T | undefined;
  isFetching: boolean;
  isPending: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
}

export const Results = <T,>({
  query,
  children,
}: {
  query: State<T>;
  children: (data: T) => React.ReactNode;
}) => {
  const t = useText();
  if (query.isPending)
    return (
      <div className="grid gap-3">
        <Skeleton className="h-10 w-full max-w-sm" />
        {[1, 2, 3].map(key => (
          <Skeleton className="h-24 w-full" key={key} />
        ))}
      </div>
    );
  const status =
    query.error instanceof RequestFailure ? query.error.status : null;
  const blocked = status === 401 || status === 403 || status === 404;
  const retry = (
    <Button
      isLoading={query.isFetching}
      onClick={() => void query.refetch()}
      variant="outline"
    >
      <ArrowClockwiseIcon aria-hidden />
      {t("retry")}
    </Button>
  );
  if (blocked || !query.data)
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <WarningCircleIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>
            {t(
              blocked
                ? status === 404
                  ? "missing"
                  : "denied"
                : "load_error.title",
            )}
          </EmptyTitle>
          {!blocked && (
            <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
          )}
        </EmptyHeader>
        {!blocked && retry}
      </Empty>
    );
  return (
    <div aria-busy={query.isFetching} className="flex min-w-0 flex-col gap-5">
      {query.error && (
        <Alert variant="warning">
          <AlertDescription>
            {t("stale")} {retry}
          </AlertDescription>
        </Alert>
      )}
      {children(query.data)}
    </div>
  );
};

export const shell = "container mx-auto max-w-6xl px-4 py-8 md:py-12";

export const useParam = (key: string) =>
  useLocation({ select: l => new URLSearchParams(l.searchStr).get(key) ?? "" });
export const useMoney = () => {
  const locale = useLocale();
  return (minor: number, currency: string) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency || "PLN",
    }).format(minor / 100);
};
export const profileHref = (id: number) => "/marketplace/seller/" + String(id);
export const panel =
  "bg-card text-card-foreground min-w-0 divide-y rounded-xl border shadow-xs";
export const row =
  "flex min-w-0 flex-wrap items-center justify-between gap-3 p-4 sm:px-5";
export const small =
  "text-muted-foreground text-sm leading-relaxed wrap-anywhere";
export const actions = "flex min-w-0 flex-wrap items-center gap-2";
