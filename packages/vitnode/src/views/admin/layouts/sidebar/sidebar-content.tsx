import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { LogoVitNode } from "@/components/logo-vitnode";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { TooltipGroup } from "@/components/ui/tooltip";

import { AdminSidebarToggle } from "./sidebar-toggle";

export const SidebarAdminContent = ({
  children,
  userBar,
}: {
  children: React.ReactNode;
  userBar?: React.ReactNode;
}) => {
  const t = useTranslations("core.global.mobile_nav");

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="flex h-16 flex-row items-center justify-between gap-0 border-b">
        <Link
          className="flex w-34 max-w-full overflow-hidden rounded-md"
          dir="ltr"
          to="/admin/core"
        >
          <LogoVitNode
            className="ease-fluid h-8 w-32 shrink-0 translate-x-2 transition-transform duration-300 group-data-[collapsible=icon]:translate-x-0 motion-reduce:transition-none"
            idPrefix="vitnode-admin-logo"
            wordmarkClassName="ease-fluid transition-opacity delay-75 duration-200 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:delay-0 group-data-[collapsible=icon]:duration-150 motion-reduce:transition-none"
          />
        </Link>

        <div className="ease-fluid flex w-7 shrink-0 justify-end transition-[width] duration-300 group-data-[collapsible=icon]:w-0 motion-reduce:transition-none">
          <div className="ease-fluid shrink-0 transition-[opacity,visibility] delay-100 duration-150 group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:delay-0 group-data-[collapsible=icon]:duration-100 motion-reduce:transition-none">
            <AdminSidebarToggle placement="sidebar" />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label={t("label")} className="contents">
          {children}
        </nav>
      </SidebarContent>

      <SidebarFooter className="no-scrollbar max-h-[45svh] shrink-0 overflow-y-auto overscroll-contain">
        <TooltipGroup side="top">{userBar}</TooltipGroup>
      </SidebarFooter>
    </Sidebar>
  );
};
