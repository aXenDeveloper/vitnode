import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { lineIcon } from "@/lib/line-icon";

import type {
  SaveSsoPreferences,
  StartSsoConnection,
} from "./sso-connections-mutations";
import type {
  SsoConnectionProvider,
  SsoConnectionsApi,
} from "./sso-connections-query";

import { SettingsGroup, SettingsRow } from "../settings-group";
import { sourcedFieldsOf } from "./profile-field-state";
import { useStartFailureToast } from "./sso-start-feedback";

const ArrowsClockwiseLineIcon = lineIcon(ArrowsClockwiseIcon);

const SyncNowButton = ({
  onStart,
  provider,
}: {
  onStart: StartSsoConnection;
  provider: SsoConnectionProvider;
}) => {
  const t = useTranslations("core.auth.settings.sso");
  const showFailure = useStartFailureToast(provider.name);
  const [isPending, setIsPending] = React.useState(false);

  return (
    <Button
      aria-label={t("sync.sync_now_aria", { provider: provider.name })}
      isLoading={isPending}
      onClick={async () => {
        setIsPending(true);
        const result = await onStart({
          intent: "sync",
          providerId: provider.id,
        });

        if (!result.ok) {
          // `onStart` reports failures instead of rejecting; on success the page leaves.
          // react-doctor-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
          setIsPending(false);
          showFailure(result);
        }
      }}
      size="sm"
      variant="outline"
    >
      <ArrowsClockwiseIcon aria-hidden="true" />
      {t("sync.sync_now")}
    </Button>
  );
};

const SignInSwitch = ({
  onSavePreferences,
  provider,
}: {
  onSavePreferences: SaveSsoPreferences;
  provider: SsoConnectionProvider;
}) => {
  const t = useTranslations("core.auth.settings.sso");
  const tErrors = useTranslations("core.global.errors");
  const [saving, setSaving] = React.useState<boolean | null>(null);

  return (
    <label className="text-foreground flex cursor-pointer items-center gap-2 text-sm">
      <Switch
        aria-label={t("sync.on_sign_in", { provider: provider.name })}
        checked={saving ?? provider.connection?.syncOnSignIn ?? false}
        disabled={saving !== null}
        onCheckedChange={async checked => {
          setSaving(checked);
          const result = await onSavePreferences({
            sources: {},
            sync: { [provider.id]: checked },
          });
          setSaving(null);

          if (!result.ok) {
            toast.error(tErrors("title"), {
              description: tErrors("internal_server_error"),
            });
          }
        }}
      />
      <span aria-hidden="true">{t("sync.on_sign_in_short")}</span>
    </label>
  );
};

export const SsoSyncGroup = ({
  data,
  onSavePreferences,
  onStart,
}: {
  data: SsoConnectionsApi;
  onSavePreferences: SaveSsoPreferences;
  onStart: StartSsoConnection;
}) => {
  const t = useTranslations("core.auth.settings.sso");
  const rows = data.providers
    .filter(provider => provider.connection && provider.available)
    .map(provider => ({
      fields: sourcedFieldsOf(provider, data.sources),
      provider,
    }))
    .filter(row => row.fields.length > 0);

  if (rows.length === 0) return null;

  return (
    <SettingsGroup footer={t("sync.footer")} title={t("groups.sync")}>
      {rows.map(({ fields, provider }) => (
        <SettingsRow
          description={fields.map(field => t(`fields.${field}`)).join(", ")}
          icon={ArrowsClockwiseLineIcon}
          key={provider.id}
          label={provider.name}
          stacked
        >
          <SignInSwitch
            onSavePreferences={onSavePreferences}
            provider={provider}
          />
          <SyncNowButton onStart={onStart} provider={provider} />
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
};
