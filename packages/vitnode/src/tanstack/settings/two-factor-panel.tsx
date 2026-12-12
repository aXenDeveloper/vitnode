import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import type { TwoFactorActions } from "@/views/auth/settings/two-factor/two-factor-content";

import { DEVICES_IDENTITY_ROOT } from "@/views/auth/settings/devices/devices-query";
import { TwoFactorContent } from "@/views/auth/settings/two-factor/two-factor-content";
import {
  disableTwoFactor,
  enableTwoFactor,
  regenerateRecoveryCodes,
  setupTwoFactor,
  twoFactorQueryKey,
  twoFactorQueryOptions,
} from "@/views/auth/settings/two-factor/two-factor-query";

const ACTIONS: TwoFactorActions = {
  disable: disableTwoFactor,
  enable: enableTwoFactor,
  regenerate: regenerateRecoveryCodes,
  setup: setupTwoFactor,
};

/** Settings → Security → Authenticator app, for the signed-in member. */
export const TwoFactorPanelContent = ({ userId }: { userId: number }) => {
  const { data } = useSuspenseQuery(twoFactorQueryOptions({ userId }));
  const queryClient = useQueryClient();

  return (
    <TwoFactorContent
      actions={ACTIONS}
      onChanged={async () => {
        // Turning it on signs every other device out.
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
