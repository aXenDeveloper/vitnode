import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { useSignOutAction } from "../../auth/actions";
import { internalDestination } from "../../auth/navigation";
import { invalidateSession } from "../../auth/session-query";
import { TwoFactorSetupScreen } from "../../two-factor/setup-screen";
import { sanitizeAdminReturnTo } from "../return-to";
import { AdminSessionGuard } from "../session-guard";
import { invalidateAdminSession } from "../session-query";
import { enableAdminTwoFactor, setupAdminTwoFactor } from "./query";

const ACTIONS = { enable: enableAdminTwoFactor, setup: setupAdminTwoFactor };

/**
 * `/admin/two-factor`: what an administrator who must use two-factor sign-in
 * gets instead of the AdminCP until it is on. Runs on the AdminCP session
 * alone and continues to `returnTo` afterwards.
 */
export const AdminTwoFactorSetup = ({
  hasPassword,
  returnTo,
}: {
  hasPassword: boolean;
  returnTo?: string;
}) => {
  const t = useTranslations("core.auth.mfa_required");
  const queryClient = useQueryClient();
  const router = useRouter();
  const signOut = useSignOutAction();

  return (
    <>
      <AdminSessionGuard />
      <TwoFactorSetupScreen
        actions={ACTIONS}
        description={t("admin_desc")}
        hasPassword={hasPassword}
        onDone={async () => {
          // The public session too: a role can require it on the site as well.
          await Promise.all([
            invalidateAdminSession(queryClient),
            invalidateSession(queryClient),
          ]);
          await router.navigate({
            ...internalDestination(sanitizeAdminReturnTo(returnTo)),
            replace: true,
          });
        }}
        onSignOut={async () => await signOut({ isAdmin: true })}
      />
    </>
  );
};
