import { buildModule } from "@/builders";

import { showCookieConsentAdminRoute } from "./routes/cookies-show.route";
import { updateCookieConsentAdminRoute } from "./routes/cookies-update.route";
import { uploadSiteAppIconAdminRoute } from "./routes/general-app-icon.route";
import { listSiteSettingsImagesAdminRoute } from "./routes/general-images.route";
import { showSiteSettingsAdminRoute } from "./routes/general-show.route";
import { updateSiteSettingsAdminRoute } from "./routes/general-update.route";
import { uploadSiteSettingsImageAdminRoute } from "./routes/general-upload.route";
import { showSiteNavigationAdminRoute } from "./routes/navigation-show.route";
import { updateSiteNavigationAdminRoute } from "./routes/navigation-update.route";
import { uploadSiteNavigationImageAdminRoute } from "./routes/navigation-upload.route";
import { showSiteStatusAdminRoute } from "./routes/show.route";
import { updateSiteStatusAdminRoute } from "./routes/update.route";

export const siteAdminModule = buildModule({
  name: "site",
  routes: [
    showSiteStatusAdminRoute,
    updateSiteStatusAdminRoute,
    showSiteSettingsAdminRoute,
    updateSiteSettingsAdminRoute,
    listSiteSettingsImagesAdminRoute,
    uploadSiteSettingsImageAdminRoute,
    uploadSiteAppIconAdminRoute,
    showSiteNavigationAdminRoute,
    updateSiteNavigationAdminRoute,
    showCookieConsentAdminRoute,
    updateCookieConsentAdminRoute,
    uploadSiteNavigationImageAdminRoute,
  ],
});
