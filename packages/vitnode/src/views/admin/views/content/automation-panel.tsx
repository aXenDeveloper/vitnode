import type { ContentId } from "@vitnode/api/content/ids";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";

import type { AutomationSettings } from "./automation-view";
import type { ContentApiTarget } from "./content-request";

import { AutomationView } from "./automation-view";
import { contentApiFetch } from "./content-request";

export const AutomationPanel = ({
  target,
  itemId,
}: {
  target: ContentApiTarget;
  itemId: ContentId;
}) => {
  const locale = useLocale();
  const path = `/${encodeURIComponent(String(itemId))}/automation`;
  const query = useQuery({
    queryKey: [
      "content-automation",
      target.pluginId,
      target.permissionModule,
      itemId,
    ],
    retry: false,
    queryFn: async ({ signal }): Promise<AutomationSettings | null> => {
      const result = await contentApiFetch(
        { target, path, method: "get" },
        { signal },
      );
      if (result.status === 403) return null;
      if (!result.ok) throw new Error("Could not read the automation.");
      return await result.json();
    },
  });
  const change = useMutation({
    mutationFn: async (
      rule: {
        action: string;
        trigger: "publish" | "idle";
        days: number;
      } | null,
    ) => {
      const response = await contentApiFetch({
        target,
        path,
        method: "post",
        body: { rule, generation: query.data?.generation },
      });
      if (!response.ok) throw new Error("Could not change the automation.");
    },
    onSettled: async () => {
      await query.refetch();
    },
  });
  if (query.isPending) return <Skeleton className="h-28 w-full" />;
  if (query.data === null) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {query.isError || change.isError ? (
        <button
          type="button"
          className="min-h-11 underline"
          onClick={() => {
            change.reset();
            void query.refetch();
          }}
        >
          {locale.startsWith("pl")
            ? "Nie udało się potwierdzić reguły. Odśwież"
            : "Couldn’t confirm the rule. Refresh"}
        </button>
      ) : null}
      {query.data ? (
        <AutomationView
          key={query.data.generation ?? "new"}
          data={query.data}
          locale={locale}
          busy={change.isPending || query.isError}
          onSave={rule => change.mutate(rule)}
        />
      ) : null}
    </div>
  );
};
