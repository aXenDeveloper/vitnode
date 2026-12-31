import { useQuery } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useLocale } from "use-intl";

import { Button } from "@/components/ui/button";
import { fetcher } from "@/tanstack/fetcher";
import { adminQueryRoot } from "@/views/admin/table/query";
import { ADMIN_DEBUG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

import { useAdminPermission } from "../permissions";
import { InspectionView } from "./inspection-view";

const inspect = async (type: string) =>
  await readAdminJson(
    await fetcher({
      plugin: manifest.id,
      method: "get",
      module: "admin/debug",
      path: "/content/inspection",
      args: { query: { type } },
    }),
    "content inspection",
  );
const status = async () =>
  await readAdminJson(
    await fetcher({
      plugin: manifest.id,
      method: "get",
      module: "admin/debug",
      path: "/content/status",
    }),
    "content diagnostics",
  );

export const Inspection = () => {
  const enabled = useAdminPermission(ADMIN_DEBUG_PERMISSIONS.system);
  const pl = useLocale().startsWith("pl");
  const [selected, setSelected] = React.useState("");
  const summary = useQuery({
    queryKey: adminQueryRoot("content-status"),
    queryFn: status,
    enabled: false,
    retry: false,
    gcTime: 0,
  });
  const details = useQuery({
    queryKey: [...adminQueryRoot("content-inspection"), selected],
    queryFn: async () => await inspect(selected),
    enabled: enabled && Boolean(selected) && Boolean(summary.data),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (!enabled) return null;
  return (
    <section className="my-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Content Engine</h2>
        <Button
          variant="outline"
          isLoading={summary.isFetching}
          onClick={() => {
            setSelected("");
            void summary.refetch();
          }}
        >
          {pl ? "Sprawdź typy treści" : "Check content types"}
        </Button>
      </div>
      {summary.isError || details.isError ? (
        <p role="alert">
          {pl ? "Nie udało się sprawdzić treści." : "Content check failed."}
        </p>
      ) : null}
      {summary.data && !summary.isError ? (
        <InspectionView
          rows={summary.data.contentTypes}
          pl={pl}
          selected={selected}
          onSelect={setSelected}
          busy={details.isFetching}
          {...(details.data && !details.isError
            ? { details: details.data }
            : {})}
        />
      ) : null}
    </section>
  );
};
