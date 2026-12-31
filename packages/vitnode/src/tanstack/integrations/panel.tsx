import { PlugIcon, ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";
import {
  SettingsGroup,
  SettingsRow,
} from "@/views/auth/settings/settings-group";
import { SsoProviderMark } from "@/views/auth/settings/sso/sso-provider-badge";

import type { IntegrationItem } from "./contract";

import { providerAccess, providerNameOf } from "./contract";
import {
  RemoveAccessButton,
  UpdatePermissionsButton,
} from "./permissions-button";
import { integrationQueryOptions } from "./query";

/** The permission buttons of one provider, or `null` when there is nothing to do. */
export const providerAccessActions = ({
  isConnected,
  isSignIn,
  items,
  providerId,
  providerName,
}: {
  /** The member signs in with this account. */
  isConnected: boolean;
  /** The provider has its own Connect button, which asks for permissions too. */
  isSignIn: boolean;
  items: readonly IntegrationItem[];
  providerId: string;
  providerName: string;
}) => {
  const { isGranted, needsUpdate } = providerAccess(items, providerId);
  const canUpdate = needsUpdate && (isConnected || isGranted || !isSignIn);
  const canRemove = isGranted && !isConnected;
  if (!canUpdate && !canRemove) return null;

  return (
    <>
      {canUpdate && (
        <UpdatePermissionsButton
          providerId={providerId}
          providerName={providerName}
        />
      )}
      {canRemove && (
        <RemoveAccessButton
          providerId={providerId}
          providerName={providerName}
        />
      )}
    </>
  );
};

/** Accounts only plugins use, for providers members can't sign in with. */
export const OtherAccounts = ({
  signInProviderIds,
  userId,
}: {
  signInProviderIds: readonly string[];
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.integrations");
  const query = useQuery(integrationQueryOptions(userId));

  if (query.isError) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("load_error.title")}</AlertTitle>
        <AlertDescription>{t("load_error.desc")}</AlertDescription>
        {query.error.cause !== 403 && (
          <AlertAction>
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("load_error.retry")}
            </Button>
          </AlertAction>
        )}
      </Alert>
    );
  }

  const items = query.data?.items ?? [];
  const signInIds = new Set(signInProviderIds);
  const providers = [...new Set(items.map(item => item.provider))].filter(
    id => !signInIds.has(id),
  );
  if (providers.length === 0 && (signInProviderIds.length > 0 || !query.data)) {
    return null;
  }

  return (
    <SettingsGroup
      description={t("desc")}
      section="other-accounts"
      title={t("title")}
    >
      {providers.length === 0 && (
        <li>
          <EmptyMessage
            illustration="integrations"
            icon={<PlugIcon aria-hidden weight="duotone" />}
          >
            {t("empty")}
          </EmptyMessage>
        </li>
      )}
      {providers.map(id => {
        const name = providerNameOf(id);
        const { isGranted, needsUpdate } = providerAccess(items, id);

        return (
          <SettingsRow
            description={t(
              !isGranted
                ? "status.none"
                : needsUpdate
                  ? "status.outdated"
                  : "status.current",
            )}
            key={id}
            label={name}
            media={<SsoProviderMark provider={{ id, name }} />}
            stacked
          >
            {providerAccessActions({
              isConnected: false,
              isSignIn: false,
              items,
              providerId: id,
              providerName: name,
            })}
          </SettingsRow>
        );
      })}
    </SettingsGroup>
  );
};
