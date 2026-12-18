import React from "react";

import type { AdminSearchNavItem } from "@/views/admin/layouts/search/flatten-nav";
import type {
  AdminNavGroupDeclaration,
  AdminNavTranslator,
  NavAdminParent,
} from "@/views/admin/layouts/sidebar/nav/nav-model";

import type { useAdminPermissions } from "./permissions";

export interface AdminNavValue {
  declarations: AdminNavGroupDeclaration[];
  namespaces: string[];
  nav: NavAdminParent[];
  permissions: ReturnType<typeof useAdminPermissions>;
  searchItems: AdminSearchNavItem[];
  t: AdminNavTranslator;
}

export const AdminNavContext = React.createContext<AdminNavValue | null>(null);

export const useAdminNavValue = (): AdminNavValue => {
  const value = React.use(AdminNavContext);

  if (value === null) {
    throw new Error(
      "useAdminNav must be rendered inside <AdminNavProvider>. The AdminCP shell mounts one.",
    );
  }

  return value;
};

export const useAdminNav = (): NavAdminParent[] => useAdminNavValue().nav;
