import {
  ArrowClockwiseIcon,
  DownloadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { defaultStringifySearch, useLocation } from "@tanstack/react-router";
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
import { useTranslations } from "use-intl";

import { manifest } from "../manifest.gen";

export const plugin = manifest.id;
export const useText = () => useTranslations("@vitnode/downloads.ui");
export const useManage = () => useTranslations("@vitnode/downloads.manage");
export const adminKey = ["vitnode", "admin", plugin] as const;
export const useCatalogFilter = () =>
  useLocation({
    select: ({ search }): string => {
      const q: unknown = search.q;
      return typeof q === "string" ? q : "";
    },
  });

export const catalogSearch = (q: string) =>
  q ? defaultStringifySearch({ q }) : "";
export const resourceHref = (id: number, q = "") =>
  `/downloads/resource/${id}${catalogSearch(q)}`;

export class RequestFailure extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Downloads request failed");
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
                ? "rejected"
                : "load_error.desc",
        ),
      });
      return;
    }
    close?.();
    toast.success(title, { description });
    await Promise.all(
      [[plugin], adminKey].map(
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
        <DownloadSimpleIcon aria-hidden weight="duotone" />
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

export const shell = "container mx-auto max-w-5xl px-4 py-8 md:py-12";
