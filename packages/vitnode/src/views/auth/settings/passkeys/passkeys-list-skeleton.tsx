import { Skeleton } from "@/components/ui/skeleton";

import { SETTINGS_ROW, SettingsGroup } from "../settings-group";

const ROW_IDS = Array.from({ length: 2 }, (_, i) => `s-passkey-${i}`);

export const PasskeysListSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-3">
    <Skeleton className="h-6 w-28" />
    <Skeleton className="h-5 w-full max-w-md" />
    <SettingsGroup>
      {ROW_IDS.map(id => (
        <li className={SETTINGS_ROW} key={id}>
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton className="h-5 w-40 max-w-full" />
            <Skeleton className="h-5 w-56 max-w-full" />
          </div>
        </li>
      ))}
    </SettingsGroup>
  </div>
);
