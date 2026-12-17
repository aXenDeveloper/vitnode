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

export const SsoConnectionsPanelContent = ({
  nameCode,
  navigate,
  search,
  userId,
}: {
  nameCode: string;
  navigate: (options: { search: SsoSettingsSearch }) => Promise<void>;
  search: SsoSettingsSearch;
  userId: number;
}) => {
  const { data } = useSuspenseQuery(ssoConnectionsQueryOptions({ userId }));
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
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
      <SsoConnectionsHeading />
      <SsoConnectionsContent
        data={data}
        onDisconnect={actions.onDisconnect}
        onSavePreferences={actions.onSavePreferences}
        onStart={actions.onStart}
        profile={profile}
      />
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
