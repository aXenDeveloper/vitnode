import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Empty, EmptyTitle } from "@vitnode/core/components/ui/empty";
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
    await client.invalidateQueries({ queryKey: [plugin] });
    toast.success(t("saved"), { description: t("savedDesc") });
  };
};
export const Waiting = ({
  query,
}: {
  query: {
    error: Error | null;
    isPending: boolean;
    refetch: () => Promise<unknown>;
  };
}) => {
  const t = useText();
  if (query.isPending) return <Skeleton className="h-52 w-full" />;
  const denied = query.error?.message === "403";
  return (
    <Empty role="alert">
      <EmptyTitle>{t(denied ? "denied" : "failed")}</EmptyTitle>
      {!denied && (
        <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
      )}
    </Empty>
  );
};
