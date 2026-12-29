import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcherClient } from "@/lib/fetcher-client";

import { RouteMessages } from "../i18n/route-messages";
import { useSiteMetadata } from "../site-settings/hooks";
import {
  NEWSLETTER_UNSUBSCRIBE_NAMESPACES,
  type NewsletterUnsubscribeSearch,
} from "./unsubscribe-route";

type State =
  | { kind: "error" }
  | { kind: "invalid" }
  | { kind: "pending" }
  | { kind: "resubscribed" }
  | { kind: "unsubscribed"; undoToken: string };

const unsubscribe = async (token: string): Promise<State> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { query: { token } },
      method: "post",
      module: "users",
      path: "/newsletter/unsubscribe",
    });
    if (response.status === 400) return { kind: "invalid" };
    if (!response.ok) return { kind: "error" };

    return {
      kind: "unsubscribed",
      undoToken: (await response.json()).undoToken,
    };
  } catch {
    return { kind: "error" };
  }
};

const resubscribe = async (token: string): Promise<boolean> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { token } },
      method: "post",
      module: "users",
      path: "/newsletter/resubscribe",
    });

    return response.ok;
  } catch {
    return false;
  }
};

const Header = ({
  children,
  icon,
  role,
  title,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  role: "alert" | "status";
  title: string;
}) => (
  <CardHeader className="flex flex-col items-center text-center">
    <div className="mb-3 rounded-2xl border p-3">{icon}</div>
    <CardTitle className="text-balance">
      <h1>{title}</h1>
    </CardTitle>
    <CardDescription className="leading-relaxed text-pretty" role={role}>
      {children}
    </CardDescription>
  </CardHeader>
);

const UnsubscribeCard = ({ token }: { token?: string }) => {
  const t = useTranslations("core.newsletter.unsubscribe");
  const site = useSiteMetadata().title;
  const [state, setState] = React.useState<State>(
    token ? { kind: "pending" } : { kind: "invalid" },
  );
  const [isUndoing, setIsUndoing] = React.useState(false);
  const [undoFailed, setUndoFailed] = React.useState(false);

  // In the browser on purpose, never in the loader: link scanners that
  // prefetch the page must not unsubscribe anyone.
  React.useEffect(() => {
    if (!token) return;
    let active = true;
    void unsubscribe(token).then(next => {
      if (active) setState(next);
    });

    return () => {
      active = false;
    };
  }, [token]);

  if (state.kind === "pending") {
    return (
      <CardHeader className="flex flex-col items-center gap-3">
        <Skeleton className="size-14 rounded-2xl" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-64" />
      </CardHeader>
    );
  }

  if (state.kind === "invalid" || state.kind === "error") {
    return (
      <Header
        icon={<WarningCircleIcon aria-hidden="true" className="size-8" />}
        role="alert"
        title={state.kind === "invalid" ? t("invalid_title") : t("error_title")}
      >
        {state.kind === "invalid" ? t("invalid_desc") : t("error_desc")}
      </Header>
    );
  }

  if (state.kind === "resubscribed") {
    return (
      <Header
        icon={<CheckCircleIcon aria-hidden="true" className="size-8" />}
        role="status"
        title={t("resubscribed_title")}
      >
        {t("resubscribed_desc", { site })}
      </Header>
    );
  }

  return (
    <>
      <Header
        icon={<CheckCircleIcon aria-hidden="true" className="size-8" />}
        role="status"
        title={t("title")}
      >
        {t("desc", { site })}
      </Header>
      <CardContent className="flex flex-col gap-3">
        <p className="text-muted-foreground text-center text-sm leading-relaxed">
          {t("notices")}
        </p>
        {undoFailed ? (
          <p className="text-destructive text-center text-sm" role="alert">
            {t("undo_error")}
          </p>
        ) : null}
        <Button
          className="w-full"
          isLoading={isUndoing}
          onClick={async () => {
            setIsUndoing(true);
            setUndoFailed(false);
            const ok = await resubscribe(state.undoToken);
            setIsUndoing(false);
            if (ok) setState({ kind: "resubscribed" });
            else setUndoFailed(true);
          }}
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" />
          {t("undo")}
        </Button>
      </CardContent>
    </>
  );
};

/** `/newsletter/unsubscribe?token=…`: unsubscribes on open, with an Undo. */
export const NewsletterUnsubscribeRouteContent = ({
  search,
}: {
  search: NewsletterUnsubscribeSearch;
}) => (
  <RouteMessages namespaces={NEWSLETTER_UNSUBSCRIBE_NAMESPACES}>
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16 md:min-h-[calc(100svh-4rem)]">
      <Card>
        <UnsubscribeCard key={search.token} token={search.token} />
      </Card>
    </div>
  </RouteMessages>
);
