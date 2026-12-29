import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import { useLastPresent } from "@/hooks/use-last-present";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";
import { ImportPreviewDialog } from "@/views/auth/settings/sso/import-preview-dialog";
import {
  SsoConnectionsContent,
  SsoConnectionsSkeleton,
} from "@/views/auth/settings/sso/sso-connections-content";
import {
  ssoConnectionsQueryOptions,
  ssoImportPreviewQueryOptions,
} from "@/views/auth/settings/sso/sso-connections-query";

import type { SsoSettingsSearch } from "./route-search";

import { sessionQueryOptions } from "../auth/session-query";
import { OtherAccounts, providerAccessActions } from "../integrations/panel";
import { integrationQueryOptions } from "../integrations/query";
import { useSsoConnectionActions } from "./query";

const SsoConnectionsHeading = () => {
  const t = useTranslations("core.auth.settings.nav");
  const tSettings = useTranslations("core.auth.settings");

  return (
    <SettingsPageHeading
      description={tSettings("sso.desc")}
      page="sso"
      title={t("sso")}
    />
  );
};

export const SsoConnectionsPanelPending = () => (
  <>
    <SsoConnectionsHeading />
    <SsoConnectionsSkeleton />
  </>
);

const ConnectedAccounts = ({
  integrations,
  nameCode,
  navigate,
  search,
  userId,
}: {
  integrations: boolean;
  nameCode: string;
  navigate: (options: { search: SsoSettingsSearch }) => Promise<void>;
  search: SsoSettingsSearch;
  userId: number;
}) => {
  const { data } = useSuspenseQuery(ssoConnectionsQueryOptions({ userId }));
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
  const { data: access } = useQuery({
    ...integrationQueryOptions(userId),
    enabled: integrations,
  });
  const actions = useSsoConnectionActions({ nameCode, userId });
  const profile = {
    avatarUrl: session.user?.avatarUrl ?? null,
    firstName: session.user?.firstName ?? null,
    lastName: session.user?.lastName ?? null,
  };
  const importProviderId = search.import;
  const shownImportId = useLastPresent(importProviderId ?? null);
  const preview = useQuery({
    ...ssoImportPreviewQueryOptions({
      providerId: shownImportId ?? "",
      userId,
    }),
    enabled: !!importProviderId,
  });

  const closeImport = React.useCallback(() => {
    if (importProviderId) {
      void actions.onDiscardImport({ providerId: importProviderId });
    }
    void navigate({ search: {} });
  }, [actions, importProviderId, navigate]);

  return (
    <>
      <SsoConnectionsContent
        data={data}
        onDisconnect={actions.onDisconnect}
        onSavePreferences={actions.onSavePreferences}
        onStart={actions.onStart}
        profile={profile}
        renderAccess={
          access &&
          (({ id, isConnected, name }) =>
            providerAccessActions({
              isConnected,
              isSignIn: true,
              items: access.items,
              providerId: id,
              providerName: name,
            }))
        }
      />
      {integrations ? (
        <OtherAccounts
          signInProviderIds={data.providers.map(provider => provider.id)}
          userId={userId}
        />
      ) : null}
      {shownImportId ? (
        <ImportPreviewDialog
          currentAvatarUrl={profile.avatarUrl}
          onApply={actions.onApplyImport}
          onClose={closeImport}
          open={!!importProviderId}
          preview={preview.isPending ? undefined : (preview.data ?? null)}
          providerId={shownImportId}
          providers={data.providers}
        />
      ) : null}
    </>
  );
};

export const SsoConnectionsPanelContent = ({
  integrations = false,
  sso = true,
  ...props
}: Omit<React.ComponentProps<typeof ConnectedAccounts>, "integrations"> & {
  integrations?: boolean;
  sso?: boolean;
}) => (
  <>
    <SsoConnectionsHeading />
    {sso ? (
      <ConnectedAccounts integrations={integrations} {...props} />
    ) : (
      integrations && (
        <OtherAccounts signInProviderIds={[]} userId={props.userId} />
      )
    )}
  </>
);
