import type { ContentId, ContentWorkflow } from "@vitnode/api/content";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";

import type { ContentApiTarget } from "./content-request";
import type { WorkflowSnapshot } from "./workflow-view";

import { contentApiFetch } from "./content-request";
import { WorkflowView } from "./workflow-view";

export const WorkflowPanel = ({
  itemId,
  target,
  workflow,
}: {
  itemId: ContentId;
  target: ContentApiTarget;
  workflow: ContentWorkflow;
}) => {
  const locale = useLocale();
  const pl = locale.startsWith("pl");
  const path = `/${encodeURIComponent(String(itemId))}/workflow`;
  const query = useQuery({
    queryKey: [
      "content-workflow",
      target.pluginId,
      target.permissionModule,
      itemId,
    ],
    retry: false,
    queryFn: async ({ signal }): Promise<WorkflowSnapshot | null> => {
      const result = await contentApiFetch(
        { target, path, method: "get" },
        { signal },
      );
      if (result.status === 403) return null;
      if (!result.ok) throw new Error("Could not read the workflow.");
      return await result.json();
    },
  });
  const change = useMutation({
    mutationFn: async (action: string) => {
      const result = await contentApiFetch({
        target,
        path,
        method: "post",
        body: { action, version: query.data?.version },
      });
      if (!result.ok) throw new Error("Could not change the workflow.");
    },
    onSettled: async () => {
      await query.refetch();
    },
  });
  if (query.isPending) return <Skeleton className="h-36 w-full" />;
  if (query.data === null) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {query.isError || change.isError ? (
        <div role="alert" className="flex items-center gap-3 text-sm">
          {pl
            ? "Nie udało się potwierdzić etapu pracy."
            : "Couldn’t confirm the workflow state."}
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              change.reset();
              void query.refetch();
            }}
          >
            {pl ? "Odśwież" : "Refresh"}
          </button>
        </div>
      ) : null}
      {query.data ? (
        <WorkflowView
          data={query.data}
          workflow={workflow}
          busy={change.isPending || query.isError}
          locale={locale}
          onAction={action => change.mutate(action)}
        />
      ) : null}
    </div>
  );
};
