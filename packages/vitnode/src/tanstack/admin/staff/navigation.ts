import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Where a staff form hands a finished entry. Router-global rather than
 * route-bound, because a create form navigates away from its own route.
 */
export const useStaffFormNavigate = (): ((href: string) => Promise<void>) => {
  const router = useRouter();

  return useCallback(
    async (href: string) => {
      await router.navigate({ to: href });
    },
    [router],
  );
};
