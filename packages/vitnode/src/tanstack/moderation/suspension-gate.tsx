import type { QueryClient } from "@tanstack/react-query";

import {
  ClientOnly,
  redirect,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import React from "react";

import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import { framedPopupClassName } from "@/components/ui/modal-scrim";
import { PendingDialog } from "@/components/ui/pending-dialog";
import { Skeleton } from "@/components/ui/skeleton";

import { sessionQueryOptions, useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { REPORT_NAMESPACES } from "./namespaces";

const SuspensionDialog = React.lazy(async () => {
  const { SuspensionDialog } =
    await import("@/views/moderation/warnings/suspension-dialog-content");
  return { default: SuspensionDialog };
});

export const SUSPENDED_HOME_PATH = "/";

export const redirectSuspendedSession = (
  queryClient: QueryClient,
  pathname: string,
): void => {
  const session = queryClient.getQueryData(sessionQueryOptions().queryKey);
  if (!session?.suspension || pathname === SUSPENDED_HOME_PATH) return;

  // oxlint-disable-next-line typescript/only-throw-error
  throw redirect({ replace: true, to: SUSPENDED_HOME_PATH });
};

const DialogSkeleton = ({ timed }: { timed: boolean }) => (
  <Card aria-busy="true" variant="secondary">
    <CardPanel>
      <div className="flex flex-col items-center gap-5 p-4 sm:p-7">
        <div className="flex w-full flex-col items-center gap-3">
          <Skeleton className="size-22 rounded-full" />
          <div className="flex w-full flex-col items-center gap-1">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-6 w-1/2" />
          </div>
        </div>
        {timed ? <Skeleton className="h-15 w-3/4" /> : null}
        <div className="flex w-full flex-col gap-3">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-16 w-full" />
        </div>
      </div>
    </CardPanel>
    <CardFooter className="flex-col flex-nowrap items-stretch gap-3 py-3 text-sm leading-relaxed">
      <Skeleton className="h-12 w-full" />
      {import.meta.env.DEV ? <Skeleton className="h-9 w-full" /> : null}
    </CardFooter>
  </Card>
);

export const SuspensionGate = () => {
  const { data } = useSessionQuery();
  const suspension = data?.suspension;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const away = !!suspension && pathname !== SUSPENDED_HOME_PATH;

  React.useEffect(() => {
    if (away) void navigate({ replace: true, to: SUSPENDED_HOME_PATH });
  }, [away, navigate]);

  if (!suspension || away) return null;

  return (
    <ClientOnly>
      <React.Suspense
        fallback={
          <PendingDialog className={framedPopupClassName}>
            <DialogSkeleton timed={!!suspension.endsAt} />
          </PendingDialog>
        }
      >
        <RouteMessages namespaces={REPORT_NAMESPACES}>
          <SuspensionDialog
            endsAt={suspension.endsAt ? new Date(suspension.endsAt) : null}
          />
        </RouteMessages>
      </React.Suspense>
    </ClientOnly>
  );
};
