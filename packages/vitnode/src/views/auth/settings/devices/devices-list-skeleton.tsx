import { DataTableSkeleton } from "@/components/table/data-table-content";
import { Skeleton } from "@/components/ui/skeleton";

import { SettingsGroup } from "../settings-group";

export const DevicesListSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-5">
    <SettingsGroup list={false} title={<Skeleton className="h-5 w-28" />}>
      <div className="flex items-center gap-3 py-4">
        <Skeleton className="size-9 shrink-0 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-4.5 w-48 max-w-full" />
          <Skeleton className="h-4.5 w-64 max-w-full" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
    </SettingsGroup>
    <SettingsGroup list={false} title={<Skeleton className="h-5 w-32" />}>
      <div className="-mx-4 sm:-mx-5">
        <DataTableSkeleton columns={5} rows={5} />
      </div>
    </SettingsGroup>
  </div>
);
