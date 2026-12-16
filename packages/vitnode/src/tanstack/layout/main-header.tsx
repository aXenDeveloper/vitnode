import { LegalBanners } from "../legal/legal-banners";
import { TermsGate } from "../legal/terms-gate-client";
import { SuspensionGate } from "../moderation/suspension-gate";
import { Header } from "./header";
import { UserHeader } from "./user-header";

/**
 * The site `Header` with the signed-in user's menu - what the main layout
 * renders. While the account is suspended it also shows the suspension dialog
 * and keeps the member on the home page; with outstanding Terms or a required
 * two-factor setup it sends them to that screen; an updated Privacy Policy
 * notice sits under it.
 */
export const MainHeader = (
  props: Omit<React.ComponentProps<typeof Header>, "user">,
) => (
  <>
    <Header {...props} user={<UserHeader />} />
    <LegalBanners />
    <SuspensionGate />
    <TermsGate />
  </>
);
