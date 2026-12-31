import type React from "react";

import { LinkIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { EmptyMessage } from "@/components/ui/empty";

import type { SSOProvider } from "../../sso/providers";
import type {
  DisconnectSsoConnection,
  StartSsoConnection,
} from "./sso-connections-mutations";
import type { SsoConnectionsApi } from "./sso-connections-query";

import {
  SETTINGS_ROW,
  SettingsFacts,
  SettingsGroup,
  SettingsRow,
} from "../settings-group";
import { ConnectSsoButton } from "./connect-sso-button";
import { DisconnectSsoButton } from "./disconnect-sso-button";
import { ImportSsoButton } from "./import-sso-button";
import { ssoSignInHints } from "./sso-last-method-hint";
import { SsoProviderMark } from "./sso-provider-badge";

/** Buttons for what plugins may do with an account, or `null` for none. */
export type RenderSsoAccess = (provider: {
  id: string;
  isConnected: boolean;
  name: string;
}) => React.ReactNode;

export const SsoAccountsGroup = ({
  data,
  onDisconnect,
  onStart,
  renderAccess,
  views,
}: {
  data: SsoConnectionsApi;
  onDisconnect: DisconnectSsoConnection;
  onStart: StartSsoConnection;
  renderAccess?: RenderSsoAccess;
  views: SSOProvider[];
}) => {
  const t = useTranslations("core.auth.settings.sso");

  return (
    <SettingsGroup section="sign-in-accounts" title={t("groups.accounts")}>
      {data.providers.length === 0 ? (
        <li className={SETTINGS_ROW}>
          <EmptyMessage
            illustration="integrations"
            icon={<LinkIcon aria-hidden weight="duotone" />}
          >
            {t("empty")}
          </EmptyMessage>
        </li>
      ) : (
        data.providers.map(provider => {
          const { connection } = provider;
          const view = views.find(item => item.id === provider.id) ?? {
            id: provider.id,
            name: provider.name,
          };
          const access = renderAccess?.({
            id: provider.id,
            isConnected: connection !== null,
            name: provider.name,
          });

          return (
            <SettingsRow
              description={
                connection ? (
                  <SettingsFacts
                    facts={[
                      {
                        hideLabel: true,
                        label: provider.name,
                        value: connection.accountLabel ?? t("account_unknown"),
                      },
                      {
                        label: t("connected_at"),
                        value: <DateFormat date={connection.connectedAt} />,
                      },
                    ]}
                  />
                ) : provider.available ? (
                  t("status.not_connected")
                ) : (
                  t("unavailable_desc")
                )
              }
              key={provider.id}
              label={provider.name}
              media={<SsoProviderMark provider={view} />}
              stacked={connection !== null || Boolean(access)}
            >
              {access}
              {connection &&
              provider.available &&
              provider.profileFields.length > 0 ? (
                <ImportSsoButton
                  fields={provider.profileFields}
                  onStart={onStart}
                  provider={view}
                />
              ) : null}
              {connection ? (
                <DisconnectSsoButton
                  hints={ssoSignInHints({
                    providerId: provider.id,
                    providers: data.providers,
                    signIn: data.signIn,
                  })}
                  onDisconnect={onDisconnect}
                  provider={view}
                />
              ) : null}
              {!connection && provider.available ? (
                <ConnectSsoButton
                  onStart={onStart}
                  providerId={provider.id}
                  providerName={provider.name}
                />
              ) : null}
            </SettingsRow>
          );
        })
      )}
    </SettingsGroup>
  );
};
