import type { HeaderProps } from "./header";

import { Header } from "./header";
import { MainShell, MainShellChrome, useOptionalMainShell } from "./main-shell";
import { UserHeader } from "./user-header";

/**
 * The site `Header` with the signed-in user's menu - VitNode's default top
 * bar. While the account is suspended it also shows the suspension dialog and
 * keeps the member on the home page; with outstanding Terms or a required
 * two-factor setup it sends them to that screen. Inside a `MainShell`,
 * `ThemeLayoutContent` renders those gates and the bottom bar instead.
 *
 * For a different arrangement - logo centered, menus in a sidebar, search on
 * its own row - build the header from `SiteLogo`, `SiteNav`, `SiteSearch`,
 * `SiteActions` and `SiteUserBar` inside `MainShell`.
 */
export const MainHeader = (props: Omit<HeaderProps, "user">) => {
  const shell = useOptionalMainShell();
  const header = <Header {...props} user={<UserHeader />} />;
  if (shell) return header;

  return (
    <MainShell firstSearchSourceId={props.firstSearchSourceId}>
      {header}
      <MainShellChrome />
    </MainShell>
  );
};
