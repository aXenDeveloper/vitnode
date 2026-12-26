import { buildModule } from "@/builders";

import { createUserAdminRoute } from "./routes/create.route";
import { deleteUserAdminRoute } from "./routes/delete.route";
import { accountDeletionsSummaryAdminRoute } from "./routes/deletions-summary.route";
import {
  cancelAccountDeletionAdminRoute,
  listAccountDeletionsAdminRoute,
  retryAccountDeletionAdminRoute,
} from "./routes/deletions.route";
import { listUserDevicesAdminRoute } from "./routes/devices.route";
import {
  listUserHoldsAdminRoute,
  placeUserHoldAdminRoute,
  releaseUserHoldAdminRoute,
} from "./routes/holds.route";
import { deleteUserImageAdminRoute } from "./routes/image-delete.route";
import { uploadUserImageAdminRoute } from "./routes/image-upload.route";
import {
  inspectPermissionsRoute,
  inspectScopesRoute,
} from "./routes/inspect.route";
import { listUsersAdminRoute } from "./routes/list.route";
import { resetUserMfaAdminRoute } from "./routes/mfa-reset.route";
import { userMfaAdminRoute } from "./routes/mfa.route";
import { updateUserNotificationPreferencesAdminRoute } from "./routes/notification-preferences-update.route";
import { listUserNotificationPreferencesAdminRoute } from "./routes/notification-preferences.route";
import { deleteUserPasskeyAdminRoute } from "./routes/passkey-delete.route";
import { renameUserPasskeyAdminRoute } from "./routes/passkey-rename.route";
import { listUserPasskeysAdminRoute } from "./routes/passkeys.route";
import { setPasswordUserAdminRoute } from "./routes/password.route";
import { presenceUserAdminRoute } from "./routes/presence.route";
import {
  updateUserProfileFieldsAdminRoute,
  userProfileFieldsAdminRoute,
} from "./routes/profile-fields.route";
import { revokeUserDeviceAdminRoute } from "./routes/revoke-device.route";
import { revokeUserDevicesAdminRoute } from "./routes/revoke-devices.route";
import { showUserAdminRoute } from "./routes/show.route";
import { signUpsAdminRoute } from "./routes/sign-ups.route";
import { disconnectUserSsoAdminRoute } from "./routes/sso-disconnect.route";
import { updateUserSsoPreferencesAdminRoute } from "./routes/sso-preferences.route";
import { listUserSsoAdminRoute } from "./routes/sso.route";
import { timelineUserAdminRoute } from "./routes/timeline.route";
import { updateUserAdminRoute } from "./routes/update.route";
import { verifyEmailUserAdminRoute } from "./routes/verify-email.route";

export const usersAdminModule = buildModule({
  name: "users",
  routes: [
    accountDeletionsSummaryAdminRoute,
    signUpsAdminRoute,
    listAccountDeletionsAdminRoute,
    retryAccountDeletionAdminRoute,
    cancelAccountDeletionAdminRoute,
    listUsersAdminRoute,
    inspectPermissionsRoute,
    inspectScopesRoute,
    createUserAdminRoute,
    showUserAdminRoute,
    presenceUserAdminRoute,
    timelineUserAdminRoute,
    updateUserAdminRoute,
    userProfileFieldsAdminRoute,
    updateUserProfileFieldsAdminRoute,
    verifyEmailUserAdminRoute,
    setPasswordUserAdminRoute,
    listUserDevicesAdminRoute,
    revokeUserDeviceAdminRoute,
    revokeUserDevicesAdminRoute,
    listUserPasskeysAdminRoute,
    renameUserPasskeyAdminRoute,
    deleteUserPasskeyAdminRoute,
    userMfaAdminRoute,
    resetUserMfaAdminRoute,
    listUserHoldsAdminRoute,
    placeUserHoldAdminRoute,
    releaseUserHoldAdminRoute,
    listUserSsoAdminRoute,
    disconnectUserSsoAdminRoute,
    updateUserSsoPreferencesAdminRoute,
    listUserNotificationPreferencesAdminRoute,
    updateUserNotificationPreferencesAdminRoute,
    uploadUserImageAdminRoute,
    deleteUserImageAdminRoute,
    deleteUserAdminRoute,
  ],
});
