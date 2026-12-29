import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import type { TwoFactorActions } from "@/views/auth/settings/two-factor/two-factor-content";

import { DEVICES_IDENTITY_ROOT } from "@/views/auth/settings/devices/devices-query";
import { TwoFactorContent } from "@/views/auth/settings/two-factor/two-factor-content";
import {
  confirmTwoFactorChange,
  disableTwoFactor,
  enableTwoFactor,
  regenerateRecoveryCodes,
  setupTwoFactor,
  startTwoFactorChange,
  twoFactorQueryKey,
  twoFactorQueryOptions,
} from "@/views/auth/settings/two-factor/two-factor-query";
import { withoutOwnNotificationToast } from "@/views/notifications/own-action-notifications";

const ACTIONS: TwoFactorActions = {
  confirmChange: async input =>
    await withoutOwnNotificationToast(
      "core.mfa_app_changed",
      async () => await confirmTwoFactorChange(input),
    ),
  disable: async input =>
    await withoutOwnNotificationToast(
      "core.mfa_disabled",
      async () => await disableTwoFactor(input),
    ),
  enable: async input =>
    await withoutOwnNotificationToast(
      "core.mfa_enabled",
      async () => await enableTwoFactor(input),
    ),
  regenerate: regenerateRecoveryCodes,
  setup: setupTwoFactor,
  startChange: startTwoFactorChange,
};

/** Settings → Security → Authenticator app, for the signed-in member. */
export const TwoFactorPanelContent = ({ userId }: { userId: number }) => {
  const { data } = useSuspenseQuery(twoFactorQueryOptions({ userId }));
  const queryClient = useQueryClient();

  return (
    <TwoFactorContent
      actions={ACTIONS}
      onChanged={async () => {
        // Turning it on or changing the app signs every other device out.
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: twoFactorQueryKey(userId),
          }),
          queryClient.invalidateQueries({ queryKey: DEVICES_IDENTITY_ROOT }),
        ]);
      }}
      status={data}
    />
  );
};
