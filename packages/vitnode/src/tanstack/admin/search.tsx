import { useRouter } from "@tanstack/react-router";

import type { AdminUserSearch } from "@/views/admin/layouts/search/search-users";

import { SearchAdminContent } from "@/views/admin/layouts/search/search-content";

import { useAdminSearchIndex } from "./nav";
import { readAdminUserSearch } from "./user-search";

export const AdminSearch = ({
  onNavigate,
  searchUsers = readAdminUserSearch,
}: {
  onNavigate?: (href: string) => void;
  searchUsers?: AdminUserSearch;
}) => {
  const router = useRouter();
  const { items, prepare } = useAdminSearchIndex();

  return (
    <SearchAdminContent
      items={items}
      onNavigate={onNavigate ?? (href => void router.navigate({ to: href }))}
      prepareIndex={prepare}
      searchUsers={searchUsers}
    />
  );
};
