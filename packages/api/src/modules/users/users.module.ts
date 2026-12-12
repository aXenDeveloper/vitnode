import { buildModule } from "@/builders";

import { userFilesModule } from "./files/files.module";
import { userImagesModule } from "./images/images.module";
import { passkeysUserModule } from "./passkeys/passkeys.module";
import {
  accountDeletionStatusRoute,
  cancelAccountDeletionRoute,
  requestAccountDeletionRoute,
} from "./routes/account-deletion.route";
import { cancelDeletionSignInRoute } from "./routes/cancel-deletion-sign-in.route";
import { changePasswordRoute } from "./routes/change-password.route";
import { listDevicesRoute } from "./routes/devices.route";
import { mePolicyRoute } from "./routes/me-policy.route";
import { mentionedUsersRoute } from "./routes/mentioned.route";
import { mentionSuggestionsRoute } from "./routes/mentions.route";
import {
  newsletterResubscribeRoute,
  newsletterUnsubscribeRoute,
  updateMyNewsletterRoute,
} from "./routes/newsletter.routes";
import { permissionsRoute } from "./routes/permissions.route";
import { personalDataExportRoute } from "./routes/personal-data.route";
import { presenceBatchRoute } from "./routes/presence-batch.route";
import { presenceHeartbeatRoute } from "./routes/presence-heartbeat.route";
import { presenceRoute } from "./routes/presence.route";
import { profileRoute } from "./routes/profile.route";
import { resendVerificationRoute } from "./routes/resend-verification.route";
import { resetPasswordRoute } from "./routes/reset-password.route";
import { revokeDeviceRoute } from "./routes/revoke-device.route";
import { sessionRoute } from "./routes/session.route";
import { signInRoute } from "./routes/sign-in.route";
import { signOutRoute } from "./routes/sign-out.route";
import { signUpRoute } from "./routes/sign-up.route";
import { userTimelineRoute } from "./routes/timeline.route";
import { updateMeRoute } from "./routes/update-me.route";
import { updateMyPrivacyRoute } from "./routes/update-privacy.route";
import { updateMyTimeZoneRoute } from "./routes/update-time-zone.route";
import { verifyEmailRoute } from "./routes/verify-email.route";
import { ssoUserModule } from "./sso/sso.module";

export const usersModule = buildModule({
  name: "users",
  routes: [
    sessionRoute,
    signInRoute,
    cancelDeletionSignInRoute,
    signOutRoute,
    signUpRoute,
    resetPasswordRoute,
    verifyEmailRoute,
    resendVerificationRoute,
    changePasswordRoute,
    permissionsRoute,
    listDevicesRoute,
    revokeDeviceRoute,
    profileRoute,
    mePolicyRoute,
    updateMeRoute,
    updateMyTimeZoneRoute,
    updateMyPrivacyRoute,
    accountDeletionStatusRoute,
    requestAccountDeletionRoute,
    cancelAccountDeletionRoute,
    personalDataExportRoute,
    presenceHeartbeatRoute,
    presenceBatchRoute,
    presenceRoute,
    userTimelineRoute,
    mentionSuggestionsRoute,
    mentionedUsersRoute,
    newsletterUnsubscribeRoute,
    newsletterResubscribeRoute,
    updateMyNewsletterRoute,
  ],
  modules: [
    ssoUserModule,
    passkeysUserModule,
    userFilesModule,
    userImagesModule,
  ],
});
