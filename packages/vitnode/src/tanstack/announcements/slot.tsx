import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMatches, useRouterState } from "@tanstack/react-router";
import { isAnnouncementPathAllowed } from "@vitnode/api/lib/announcements/const";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useTranslations } from "use-intl";

import { AnnouncementNotice } from "@/views/announcements/announcement-notice";

import type { ActiveAnnouncement, AnnouncementQueryContext } from "./query";

import { useSessionQuery } from "../auth/session-query";
import { fetcher } from "../fetcher";
import { useLocale } from "../i18n/locale";
import { RouteMessages } from "../i18n/route-messages";
import { pluginRouteLoaderData } from "../plugin-routes/loader-data";
import {
  dismissForGuest,
  guestDismissalsServerSnapshot,
  guestDismissalsSnapshot,
  subscribeGuestDismissals,
} from "./dismissed-store";
import {
  announcementsQueryKey,
  announcementsQueryOptions,
  SITE_ANNOUNCEMENT_CONTEXT,
} from "./query";

export const ANNOUNCEMENT_NAMESPACES = ["core.announcements"] as const;

/** The longest `setTimeout` browsers honour; a later transition waits for a refocus. */
const MAX_TIMEOUT_MS = 2_147_483_647;

const isPlacement = (value: unknown): value is AnnouncementQueryContext => {
  if (!value || typeof value !== "object") return false;
  const { family, resourceId } = value as Record<string, unknown>;

  return typeof family === "string" && typeof resourceId === "string";
};

/**
 * The deepest route's `announcementPlacement` from its loader data, so a
 * forum page asks for its forum's notices and every other page for the
 * site's. The server checks the resource again; this only picks the question.
 */
const useAnnouncementContext = (): AnnouncementQueryContext =>
  useMatches({
    select: matches => {
      for (const match of matches.toReversed()) {
        // Plugin pages keep their loader's answer under `data`.
        const data: unknown =
          pluginRouteLoaderData(match.loaderData) ?? match.loaderData;
        const placement =
          data && typeof data === "object"
            ? (data as { announcementPlacement?: unknown })
                .announcementPlacement
            : undefined;
        if (isPlacement(placement)) return placement;
      }

      return SITE_ANNOUNCEMENT_CONTEXT;
    },
    structuralSharing: true,
  });

/** Re-asks at the next transition the server named, without polling in between. */
const useRefetchAtTransition = (
  data: undefined | { nextTransitionAt: null | string; serverNow: string },
  dataUpdatedAt: number,
  refetch: () => unknown,
) => {
  React.useEffect(() => {
    if (!data?.nextTransitionAt) return;
    const remaining =
      Date.parse(data.nextTransitionAt) -
      Date.parse(data.serverNow) -
      (Date.now() - dataUpdatedAt);
    if (remaining > MAX_TIMEOUT_MS) return;
    const timer = setTimeout(
      () => void refetch(),
      Math.max(remaining, 0) + 250,
    );

    return () => clearTimeout(timer);
  }, [data, dataUpdatedAt, refetch]);
};

const Notices = ({
  items,
  onDismissed,
  viewerId,
}: {
  items: ActiveAnnouncement[];
  onDismissed: (item: ActiveAnnouncement) => void;
  viewerId: null | number;
}) => {
  const t = useTranslations("core.announcements");
  const guestDismissed = React.useSyncExternalStore(
    subscribeGuestDismissals,
    guestDismissalsSnapshot,
    guestDismissalsServerSnapshot,
  );
  const [hidden, setHidden] = React.useState<ReadonlySet<number>>(new Set());
  const nextRef = React.useRef<HTMLDivElement>(null);
  const focusNext = React.useRef(false);

  const visible = items.filter(
    item =>
      !hidden.has(item.id) &&
      !(
        viewerId === null &&
        (guestDismissed[String(item.id)] ?? 0) >= item.contentRevision
      ),
  );
  const [current] = visible;

  React.useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    // The next notice takes the dismissed one's place; keyboard users land
    // on it instead of at the top of the document.
    nextRef.current?.focus({ preventScroll: true });
  }, [current?.id]);

  if (!current) return null;

  const onDismiss = () => {
    focusNext.current = visible.length > 1;
    setHidden(previous => new Set(previous).add(current.id));
    if (viewerId === null) {
      dismissForGuest(current.id, current.contentRevision);
    } else {
      onDismissed(current);
    }
  };

  return (
    <div className="container mx-auto px-4 pt-4">
      <AnnouncementNotice
        body={current.body}
        cta={current.cta}
        dismissLabel={t("dismiss", { title: current.title })}
        key={current.id}
        onDismiss={current.dismissible ? onDismiss : undefined}
        ref={nextRef}
        regionLabel={t("region_label")}
        title={current.title}
        tone={current.tone}
      />
    </div>
  );
};

/**
 * The page's announcement, between the header and the breadcrumb: at most
 * one at a time, the most specific first, the next one after a dismissal.
 * Nothing on management surfaces (AdminCP, ModeratorCP) or blocking account
 * flows. Mounted by `ThemeLayoutContent`; warm it with `loadAnnouncements`.
 */
export const AnnouncementSlot = () => {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const allowed = isAnnouncementPathAllowed(pathname);
  const context = useAnnouncementContext();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { data: session } = useSessionQuery();
  const viewerId = session?.user?.id ?? null;
  const { data, dataUpdatedAt, refetch } = useQuery({
    ...announcementsQueryOptions({ context, locale, viewerId }),
    enabled: allowed,
    // A viewer switch (a shared render read as a guest, then the session
    // arrived) keeps the guest's notice until the member's answer lands.
    placeholderData: keepPreviousData,
  });
  useRefetchAtTransition(data, dataUpdatedAt, refetch);

  const dismiss = useMutation({
    mutationFn: async (item: ActiveAnnouncement) => {
      const response = await fetcher({
        plugin: manifest.id,
        args: {
          body: { contentRevision: item.contentRevision },
          params: { id: item.id },
        },
        method: "post",
        module: "announcements",
        path: "/{id}/dismiss",
      });
      if (!response.ok) throw new Error(`Dismiss answered ${response.status}.`);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: announcementsQueryKey });
    },
  });

  if (!allowed || !data?.items.length) return null;

  return (
    <React.Suspense fallback={null}>
      <RouteMessages namespaces={ANNOUNCEMENT_NAMESPACES}>
        <Notices
          items={data.items}
          onDismissed={item => dismiss.mutate(item)}
          viewerId={viewerId}
        />
      </RouteMessages>
    </React.Suspense>
  );
};
