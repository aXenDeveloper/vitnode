import {
  BookOpenIcon,
  BugIcon,
  DotsThreeIcon,
  GlobeIcon,
  HouseIcon,
  MegaphoneIcon,
  QuestionIcon,
  SignOutIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { NewTabIndicator } from "@/components/new-tab-indicator";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ThemeSwitcherMenu } from "@/components/switchers/themes/theme-switcher-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { UserMenuIdentity } from "@/components/user-menu-identity";
import {
  VITNODE_DOCS_URL,
  VITNODE_ISSUES_URL,
  VITNODE_RELEASES_URL,
  VITNODE_WEBSITE_URL,
} from "@/lib/docs-links";

export interface AdminUserBarUser {
  avatarColor: string;
  email: string;
  name: string;
  nameCode: string;
}

const labelClass =
  "ease-fluid truncate transition-opacity duration-150 group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none";

const UtilityLink = ({
  href,
  title,
  children,
}: {
  children: React.ReactNode;
  href: string;
  title: string;
}) => {
  const t = useTranslations("core.global");

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        className="gap-2.5 transition-[background-color,color,scale] pointer-coarse:h-11"
        // `render` puts the button's children inside the link.
        // react-doctor-disable-next-line react-doctor/anchor-has-content
        render={<a href={href} rel="noopener noreferrer" target="_blank" />}
        tooltip={title}
      >
        {children}
        <span className={labelClass}>
          {title} <span className="sr-only">{t("opens_in_new_tab")}</span>
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};

export const UserBarAdminContent = ({
  debugStatus,
  languageSwitcher,
  onSignOut,
  user,
}: {
  debugStatus?: React.ReactNode;
  languageSwitcher?: React.ReactNode;
  onSignOut: () => Promise<void> | void;
  user: AdminUserBarUser;
}) => {
  const t = useTranslations("admin.global.nav.user_bar");
  const tNav = useTranslations("admin.global.nav");
  const { isMobile, setOpenMobile } = useSidebar();
  const canViewDebug = useAdminStaffPermission(
    coreStaffPermissions.admin.debug.canView,
  );

  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarMenu className="shrink-0 gap-0.5">
      {canViewDebug && (
        <SidebarMenuItem className="pb-1">
          <SidebarMenuButton
            className="bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-foreground/10 relative h-10 gap-2.5 shadow-xs transition-[background-color,height,scale] duration-200 pointer-coarse:h-11"
            render={<Link onClick={closeOnMobile} to="/admin/core/debug" />}
            tooltip={t("debug")}
          >
            <BugIcon aria-hidden weight="duotone" />
            <span className={labelClass}>{t("debug")}</span>
            {debugStatus}
          </SidebarMenuButton>
        </SidebarMenuItem>
      )}
      <UtilityLink href={VITNODE_DOCS_URL} title={tNav("documentation")}>
        <BookOpenIcon aria-hidden weight="duotone" />
      </UtilityLink>
      <UtilityLink href={VITNODE_ISSUES_URL} title={t("report_issue")}>
        <QuestionIcon aria-hidden weight="duotone" />
      </UtilityLink>
      <SidebarMenuItem className="border-sidebar-border mt-1.5 border-t pt-1.5">
        <DropdownMenu>
          <SidebarMenuButton
            aria-label={user.name}
            className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground gap-2.5 p-1 pe-2 transition-[background-color,height,padding,scale] duration-200"
            render={<DropdownMenuTrigger />}
            size="lg"
            tooltip={user.name}
          >
            <Avatar alt="" size={32} user={user} />
            <span className="ease-fluid grid min-w-0 flex-1 gap-0.5 leading-tight transition-opacity duration-150 group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none">
              <span className="truncate font-medium">{user.name}</span>
              <span className="text-muted-foreground truncate text-xs">
                {t("administrator")}
              </span>
            </span>
            <DotsThreeIcon aria-hidden />
          </SidebarMenuButton>

          <DropdownMenuContent
            align="end"
            className="w-(--anchor-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="flex items-center gap-2 p-1 font-normal">
              <UserMenuIdentity user={user} />
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link target="_blank" to="/" />}>
                <HouseIcon aria-hidden weight="duotone" />
                {t("home_page")}
                <NewTabIndicator />
              </DropdownMenuItem>
              {canViewDebug && (
                <DropdownMenuItem
                  render={
                    <Link onClick={closeOnMobile} to="/admin/core/debug" />
                  }
                >
                  <BugIcon aria-hidden weight="duotone" />
                  {t("debug")}
                  {debugStatus}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                render={
                  // `render` puts the item's label inside the link.
                  // react-doctor-disable-next-line react-doctor/anchor-has-content
                  <a
                    href={VITNODE_RELEASES_URL}
                    rel="noopener noreferrer"
                    target="_blank"
                  />
                }
              >
                <MegaphoneIcon aria-hidden weight="duotone" />
                {tNav("whats_new")}
                <NewTabIndicator />
              </DropdownMenuItem>
              <DropdownMenuItem
                render={
                  // `render` puts the item's label inside the link.
                  // react-doctor-disable-next-line react-doctor/anchor-has-content
                  <a
                    href={VITNODE_WEBSITE_URL}
                    rel="noopener noreferrer"
                    target="_blank"
                  />
                }
              >
                <GlobeIcon aria-hidden weight="duotone" />
                {t("website")}
                <NewTabIndicator />
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <ThemeSwitcherMenu />
              {languageSwitcher}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onSignOut} variant="destructive">
              <SignOutIcon aria-hidden />
              {t("log_out")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
};
