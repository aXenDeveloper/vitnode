import { DataTableSkeleton } from "@/components/table/data-table-content";
import { Skeleton } from "@/components/ui/skeleton";

import { SETTINGS_ROW, SettingsGroup } from "../settings-group";

export const DevicesListSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-5">
    <SettingsGroup title={<Skeleton className="h-5 w-28" />}>
      <li className={SETTINGS_ROW}>
        <Skeleton className="size-9 shrink-0 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
      </li>
    </SettingsGroup>
    <SettingsGroup list={false} title={<Skeleton className="h-5 w-32" />}>
      <div className="-mx-4 sm:-mx-5">
        <DataTableSkeleton columns={5} rows={5} />
      </div>
    </SettingsGroup>
  </div>
);
