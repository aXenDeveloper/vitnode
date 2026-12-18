import { Link } from "@tanstack/react-router";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { cn } from "cn";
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
import { TooltipWithContent } from "@/components/ui/tooltip";
import { UserMenuIdentity } from "@/components/user-menu-identity";
import { BookOpenIcon } from "@/icons/book-open";
import { BugIcon } from "@/icons/bug";
import { GlobeIcon } from "@/icons/globe";
import { HouseIcon } from "@/icons/house";
import { MegaphoneIcon } from "@/icons/megaphone";
import { QuestionIcon } from "@/icons/question";
import { SignOutIcon } from "@/icons/sign-out";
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

const utilityClass =
  "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring relative flex size-9 shrink-0 items-center justify-center rounded-md outline-none transition-[width,height] duration-300 ease-fluid motion-reduce:transition-none focus-visible:ring-2 group-data-[collapsible=icon]:size-8 pointer-coarse:size-11";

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
      <TooltipWithContent text={title}>
        <a
          className={utilityClass}
          href={href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {children}
          <span className="sr-only">
            {title} {t("opens_in_new_tab")}
          </span>
        </a>
      </TooltipWithContent>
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

  return (
    // Keep each utility on the grid diagonal. Trading column width for row
    // height lets the same buttons move from a row to a stack without remounting.
    <SidebarMenu
      className={cn(
        "ease-fluid grid gap-0 transition-[grid-template-columns,grid-template-rows] duration-300 motion-reduce:transition-none",
        canViewDebug ? "[--tools:4]" : "[--tools:3]",
        "grid-cols-[repeat(var(--tools),--spacing(9.5))_1fr] grid-rows-[repeat(var(--tools),0px)_auto] pointer-coarse:grid-cols-[repeat(var(--tools),--spacing(11))_1fr]",
        "group-data-[collapsible=icon]:grid-cols-[repeat(var(--tools),0px)_1fr] group-data-[collapsible=icon]:grid-rows-[repeat(var(--tools),--spacing(8.5))_auto]",
        "[&>li:nth-child(2)]:[grid-area:2/2] [&>li:nth-child(3)]:[grid-area:3/3] [&>li:nth-child(4)]:[grid-area:4/4]",
      )}
    >
      <UtilityLink href={VITNODE_DOCS_URL} title={tNav("documentation")}>
        <BookOpenIcon aria-hidden className="size-4" />
      </UtilityLink>
      <UtilityLink href={VITNODE_RELEASES_URL} title={tNav("whats_new")}>
        <MegaphoneIcon aria-hidden className="size-4" />
      </UtilityLink>
      <UtilityLink href={VITNODE_ISSUES_URL} title={t("report_issue")}>
        <QuestionIcon aria-hidden className="size-4" />
      </UtilityLink>
      {canViewDebug && (
        <SidebarMenuItem>
          <TooltipWithContent text={t("debug")}>
            <Link
              className={utilityClass}
              onClick={() => {
                if (isMobile) setOpenMobile(false);
              }}
              to="/admin/core/debug"
            >
              <BugIcon aria-hidden className="size-4" />
              <span className="sr-only">{t("debug")}</span>
              <span className="bg-sidebar absolute end-0 top-0 rounded-full empty:hidden [&>svg]:size-3.5">
                {debugStatus}
              </span>
            </Link>
          </TooltipWithContent>
        </SidebarMenuItem>
      )}
      <SidebarMenuItem className="justify-self-end [grid-area:-2/-2] group-data-[collapsible=icon]:me-0.5">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                aria-label={user.name}
                className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground size-9 justify-center rounded-full p-0 transition-[width,height,scale] duration-300 group-data-[collapsible=icon]:p-0! pointer-coarse:size-11"
                size="lg"
              />
            }
          >
            <Avatar className="size-7" size={28} user={user} />
          </DropdownMenuTrigger>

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
                <HouseIcon aria-hidden />
                {t("home_page")}
                <NewTabIndicator />
              </DropdownMenuItem>
              {canViewDebug && (
                <DropdownMenuItem render={<Link to="/admin/core/debug" />}>
                  <BugIcon aria-hidden />
                  {t("debug")}
                  {debugStatus}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                render={
                  <a
                    href={VITNODE_WEBSITE_URL}
                    rel="noopener noreferrer"
                    target="_blank"
                  />
                }
              >
                <GlobeIcon aria-hidden />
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
