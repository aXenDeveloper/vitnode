import {
  ArrowsClockwiseIcon,
  FloppyDiskIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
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
export const useText = () => useTranslations("@vitnode/commerce.ui");
export const useNav = () => useTranslations("@vitnode/commerce.admin.nav");
export const check = async <T,>(res: {
  json: () => Promise<T>;
  status: number;
}) => {
  if (res.status !== 200) throw new Error(String(res.status));
  return res.json();
};
export const useRefresh = () => {
  const client = useQueryClient(),
    t = useText();
  return async (ok: boolean) => {
    if (!ok) {
      toast.error(t("failed"));
      return;
    }
    try {
      await client.invalidateQueries(
        { queryKey: [plugin] },
        { throwOnError: true },
      );
    } catch {
      toast.warning(t("refresh_error"));
      return;
    }
    toast.success(t("saved"), { description: t("savedDesc") });
  };
};

interface LoadState {
  error: Error | null;
  isFetching: boolean;
  isPending: boolean;
  refetch: () => Promise<unknown>;
}
export const SaveLabel = () => {
  const t = useText();
  return (
    <>
      <FloppyDiskIcon aria-hidden weight="duotone" />
      {t("save")}
    </>
  );
};
const Retry = ({ query }: { query: LoadState }) => {
  const t = useText();
  return (
    <Button
      isLoading={query.isFetching}
      onClick={() => void query.refetch()}
      size="sm"
      variant="outline"
    >
      <ArrowsClockwiseIcon aria-hidden />
      {t("retry")}
    </Button>
  );
};
export const RefreshWarning = ({ query }: { query: LoadState }) => {
  const t = useText();
  return query.error ? (
    <Alert variant="warning">
      <AlertDescription>
        {t("refresh_error")}
        <Retry query={query} />
      </AlertDescription>
    </Alert>
  ) : null;
};
export const Waiting = ({ query }: { query: LoadState }) => {
  const t = useText();
  if (query.isPending) return <Skeleton className="h-52 w-full" />;
  const denied = query.error?.message === "403";
  return (
    <Empty role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <WarningCircleIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t(denied ? "denied" : "load_error.title")}</EmptyTitle>
        {!denied && <EmptyDescription>{t("load_error.desc")}</EmptyDescription>}
      </EmptyHeader>
      {!denied && <Retry query={query} />}
    </Empty>
  );
};
