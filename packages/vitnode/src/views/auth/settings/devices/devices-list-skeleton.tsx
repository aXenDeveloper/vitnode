import { DataTableSkeleton } from "@/components/table/data-table-content";
import { Skeleton } from "@/components/ui/skeleton";

import { SettingsGroup } from "../settings-group";

export const DevicesListSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-5">
    <SettingsGroup list={false} title={<Skeleton className="h-5 w-28" />}>
      <div className="flex flex-col gap-3 py-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <Skeleton className="h-5 w-48 max-w-full" />
        </div>
        <div className="grid gap-x-5 gap-y-2 @sm:grid-cols-2">
          <Skeleton className="h-11 w-36 max-w-full" />
          <Skeleton className="h-11 w-36 max-w-full" />
        </div>
      </div>
    </SettingsGroup>
    <SettingsGroup list={false} title={<Skeleton className="h-5 w-32" />}>
      <div className="-mx-4 sm:-mx-5">
        <DataTableSkeleton columns={5} rows={5} />
      </div>
    </SettingsGroup>
  </div>
);
