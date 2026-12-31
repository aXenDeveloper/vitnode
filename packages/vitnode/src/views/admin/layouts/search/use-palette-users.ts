import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import React from "react";
import { useDebouncedCallback } from "use-debounce";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";

import type { AdminUserSearch } from "./search-users";

import { MIN_USERS_QUERY_LENGTH, USERS_DEBOUNCE_MS } from "./constants";
import { adminSearchUsersQueryKey } from "./search-users";

/**
 * The members matching `query`, read after a pause in typing. `query` is the
 * trimmed text in the field.
 */
export const usePaletteUsers = ({
  open,
  query,
  searchUsers,
}: {
  open: boolean;
  query: string;
  searchUsers: AdminUserSearch | undefined;
}) => {
  const [usersQuery, setUsersQuery] = React.useState("");
  const debounceUsersQuery = useDebouncedCallback(
    setUsersQuery,
    USERS_DEBOUNCE_MS,
  );
  const canViewUsers = useAdminStaffPermission(
    coreStaffPermissions.admin.users.canView,
  );

  const hasUserSearch = canViewUsers && searchUsers !== undefined;
  const trimmedUsersQuery = usersQuery.trim();
  const canSearchUsers =
    open &&
    hasUserSearch &&
    query.length >= MIN_USERS_QUERY_LENGTH &&
    trimmedUsersQuery.length >= MIN_USERS_QUERY_LENGTH;

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: adminSearchUsersQueryKey(trimmedUsersQuery),
    queryFn: async () => (await searchUsers?.(trimmedUsersQuery)) ?? [],
    enabled: canSearchUsers,
    placeholderData: canSearchUsers ? keepPreviousData : undefined,
    staleTime: 30_000,
  });

  return {
    debounceUsersQuery,
    hasFailed: canSearchUsers && isError && !data,
    isWaiting:
      hasUserSearch &&
      query.length >= MIN_USERS_QUERY_LENGTH &&
      (isFetching || trimmedUsersQuery !== query),
    refetch,
    showHint:
      hasUserSearch &&
      query.length > 0 &&
      query.length < MIN_USERS_QUERY_LENGTH,
    users: canSearchUsers ? data : undefined,
  };
};
