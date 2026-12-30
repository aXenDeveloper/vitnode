import { Skeleton } from "@/components/ui/skeleton";

import type {
  DisconnectSsoConnection,
  SaveSsoPreferences,
  StartSsoConnection,
} from "./sso-connections-mutations";
import type { SsoConnectionsApi } from "./sso-connections-query";
import type { SsoProfileSnapshot } from "./sso-fields-group";

import { normalizeSSOProviders } from "../../sso/providers";
import { SettingsGroup, SettingsRowSkeleton } from "../settings-group";
import { type RenderSsoAccess, SsoAccountsGroup } from "./sso-accounts-group";
import { SsoFieldsGroup } from "./sso-fields-group";
import { SsoSyncGroup } from "./sso-sync-group";

export const SsoConnectionsContent = ({
  data,
  onDisconnect,
  onSavePreferences,
  onStart,
  profile,
  renderAccess,
}: {
  data: SsoConnectionsApi;
  onDisconnect: DisconnectSsoConnection;
  onSavePreferences: SaveSsoPreferences;
  onStart: StartSsoConnection;
  profile: SsoProfileSnapshot;
  renderAccess?: RenderSsoAccess;
}) => {
  const views = normalizeSSOProviders(
    data.providers.map(({ icon, id, name }) => ({ icon, id, name })),
  );

  return (
    <div className="flex flex-col gap-5">
      <SsoAccountsGroup
        data={data}
        onDisconnect={onDisconnect}
        onStart={onStart}
        renderAccess={renderAccess}
        views={views}
      />
      <SsoFieldsGroup
        data={data}
        onSavePreferences={onSavePreferences}
        profile={profile}
      />
      <SsoSyncGroup
        data={data}
        onSavePreferences={onSavePreferences}
        onStart={onStart}
      />
    </div>
  );
};

const SkeletonGroup = ({ rows }: { rows: number }) => (
  <div className="flex flex-col gap-2">
    <Skeleton className="mx-4 h-4 w-32" />
    <SettingsGroup>
      {Array.from({ length: rows }, (_, row) => (
        <SettingsRowSkeleton
          control="h-8 w-24 rounded-md"
          key={row}
          media="size-10 rounded-lg"
        />
      ))}
    </SettingsGroup>
  </div>
);

export const SsoConnectionsSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-5">
    <SkeletonGroup rows={3} />
    <SkeletonGroup rows={3} />
  </div>
);
