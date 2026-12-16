import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type {
  AdminReauthOutcome,
  AdminReauthRequest,
} from "@/lib/fetcher/admin-reauth";

import { registerAdminReauthHost } from "@/lib/fetcher/admin-reauth";
import { removeAdminIdentityQueries } from "@/tanstack/admin/queries";

import { AdminReauthDialog } from "./reauth-dialog";

interface Pending {
  request: AdminReauthRequest;
  resolve: (outcome: AdminReauthOutcome) => void;
}

/**
 * Mounts the AdminCP's confirmation dialog for the browser fetcher. Rendered
 * once, by the AdminCP shell. A change refused for want of a recent
 * confirmation waits here; leaving the AdminCP (unmount) declines it.
 */
export const AdminReauthHost = () => {
  const queryClient = useQueryClient();
  const [pending, setPending] = React.useState<null | Pending>(null);
  const pendingRef = React.useRef<null | Pending>(null);

  React.useEffect(() => {
    const unregister = registerAdminReauthHost(
      async request =>
        await new Promise<AdminReauthOutcome>(resolve => {
          const next = { request, resolve };
          pendingRef.current = next;
          setPending(next);
        }),
    );

    return () => {
      unregister();
      pendingRef.current?.resolve("declined");
      pendingRef.current = null;
    };
  }, []);

  if (!pending) return null;

  return (
    <AdminReauthDialog
      key={`${pending.request.method} ${pending.request.module}${pending.request.path}`}
      onClose={outcome => {
        // Resolved once: a second click or a close after "Apply" is ignored.
        if (pendingRef.current !== pending) return;
        pendingRef.current = null;
        setPending(null);
        pending.resolve(outcome);
      }}
      onExpired={() => {
        // The session guard sees the identity go and sends the admin to sign
        // in, with a sanitized return path.
        removeAdminIdentityQueries(queryClient);
      }}
      request={pending.request}
    />
  );
};
