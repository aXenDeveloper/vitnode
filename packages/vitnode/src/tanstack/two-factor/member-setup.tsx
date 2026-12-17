import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import type { TwoFactorActions } from "@/views/auth/settings/two-factor/two-factor-content";

import { DEVICES_IDENTITY_ROOT } from "@/views/auth/settings/devices/devices-query";
import {
  enableTwoFactor,
  setupTwoFactor,
  twoFactorQueryKey,
} from "@/views/auth/settings/two-factor/two-factor-query";
import { withoutOwnNotificationToast } from "@/views/notifications/own-action-notifications";

import { useSignOutAction } from "../auth/actions";
import { internalDestination } from "../auth/navigation";
import { sanitizeReturnTo } from "../auth/return-to";
import { invalidateSession } from "../auth/session-query";
import { TwoFactorSetupScreen } from "./setup-screen";

const ACTIONS: Pick<TwoFactorActions, "enable" | "setup"> = {
  enable: async input =>
    await withoutOwnNotificationToast(
      "core.mfa_enabled",
      async () => await enableTwoFactor(input),
    ),
  setup: setupTwoFactor,
};

/**
 * `/two-factor/setup`: the one place a member whose role requires two-factor
 * sign-in can go until it is on. Continues to `returnTo` afterwards.
 */
export const MemberTwoFactorSetup = ({
  hasPassword,
  returnTo,
  userId,
}: {
  hasPassword: boolean;
  returnTo?: string;
  userId: number;
}) => {
  const t = useTranslations("core.auth.mfa_required");
  const queryClient = useQueryClient();
  const router = useRouter();
  const signOut = useSignOutAction();

  return (
    <TwoFactorSetupScreen
      actions={ACTIONS}
      description={t("desc")}
      hasPassword={hasPassword}
      onDone={async () => {
        // The session must be fresh before navigating: the layout would send
        // the member back here otherwise.
        await Promise.all([
          invalidateSession(queryClient),
          queryClient.invalidateQueries({
            queryKey: twoFactorQueryKey(userId),
          }),
          // Turning it on signs every other device out.
          queryClient.invalidateQueries({ queryKey: DEVICES_IDENTITY_ROOT }),
        ]);
        await router.navigate({
          ...internalDestination(sanitizeReturnTo(returnTo)),
          replace: true,
        });
      }}
      onSignOut={signOut}
    />
  );
};
