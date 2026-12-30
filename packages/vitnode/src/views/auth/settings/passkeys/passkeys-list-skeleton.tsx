import { KeyIcon } from "@phosphor-icons/react/ssr";

import { Skeleton } from "@/components/ui/skeleton";

import { SettingsGroup, SettingsRowSkeleton } from "../settings-group";

const ROW_IDS = Array.from({ length: 2 }, (_, i) => `s-passkey-${i}`);

export const PasskeysListSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-3">
    <Skeleton className="h-6 w-28" />
    <Skeleton className="h-5 w-full max-w-md" />
    <SettingsGroup>
      {ROW_IDS.map(id => (
        <SettingsRowSkeleton
          control="h-8 w-18 rounded-md"
          icon={KeyIcon}
          key={id}
        />
      ))}
    </SettingsGroup>
  </div>
);
