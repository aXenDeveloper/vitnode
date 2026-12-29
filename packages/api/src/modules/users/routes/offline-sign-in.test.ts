import { expect, it } from "vitest";

import { siteOfflineGuard } from "@/middlewares/site-offline.middleware";

import { linkRoute } from "../sso/routes/link.route";
import { cancelDeletionSignInRoute } from "./cancel-deletion-sign-in.route";
import { changePasswordRoute } from "./change-password.route";
import { updateMyPrivacyRoute } from "./update-privacy.route";

const isGuarded = ({ route }: { route: object }) =>
  (route as { middleware: unknown[] }).middleware.includes(siteOfflineGuard);

// Staff who end a sign-in on one of these would be locked out of their own site.
it.each([
  ["setting a new password", changePasswordRoute],
  ["confirming a held sign-in", cancelDeletionSignInRoute],
  ["linking a sign-in provider", linkRoute],
])("keeps %s open while the site is offline", (_, route) => {
  expect(isGuarded(route)).toBe(false);
  expect(isGuarded(updateMyPrivacyRoute)).toBe(true);
});
