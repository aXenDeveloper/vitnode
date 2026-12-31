import type { ContentTarget } from "@vitnode/api/content/target";

import {
  ArrowClockwiseIcon,
  SmileyStickerIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { countFormatter } from "@/components/ui/sliding-number-utils";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";

import type {
  ReactionCatalogItem,
  ReactionsCatalog,
  ReactionSummary,
} from "./query";

import { LOGIN_PATH, returnToFor } from "../auth/redirects";
import { useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { useReactionsLive } from "./live";
import { assignPillSlots, nextPillSlots, type PillSlot } from "./pill-slots";
import {
  optimisticToggle,
  REACTIONS_QUERY_ROOT,
  reactionsCatalogQueryOptions,
  ReactionsRequestError,
  reactionSummaryQueryKey,
  reactionSummaryQueryOptions,
  reactionTitle,
  toggleReaction,
} from "./query";
import {
  popReactionIcon,
  ReactionFlight,
  type ReactionFlightPlan,
} from "./reaction-flight";
import { ReactionIcon } from "./reaction-icon";
import { ReactionPeek } from "./reaction-peek";
import { ReactionPicker } from "./reaction-picker";

const WhoReactedSheet = React.lazy(async () => await import("./who-reacted"));

/** The message namespaces the reaction bar renders with. */
export const REACTIONS_NAMESPACES = ["core.global", "core.reactions"] as const;

export interface ReactionBarProps {
  className?: string;
  /**
   * Hide the bar's own read for a record you already know nobody can react
   * to (`canReact` from a permissions read is `false` and it has no counts).
   * Defaults to `true`.
   */
  enabled?: boolean;
  /**
   * What the member reacts to. For a content type with `reactions`, build it
   * with `contentTarget` from `@vitnode/core/content`; for a custom target,
   * `{ pluginId, type, id }` as registered with `defineReactionTarget`.
   */
  target: ContentTarget;
}

const TOAST_ERROR_CODES = [
  "daily_limit",
  "item_limit",
  "locked",
  "not_found",
  "reacting_disabled",
  "reaction_daily_limit",
  "reaction_not_allowed",
  "self_reaction",
  "sign_in",
] as const;

type ToastErrorCode = (typeof TOAST_ERROR_CODES)[number];

const toastErrorCodes: ReadonlySet<string> = new Set(TOAST_ERROR_CODES);

const isToastErrorCode = (code: string): code is ToastErrorCode =>
  toastErrorCodes.has(code);

interface WhoState {
  filter: null | string;
  /** `false` while the sheet plays its exit animation, before it unmounts. */
  open: boolean;
}

const PILL_HIDDEN = {
  marginInlineEnd: "-0.25rem",
  opacity: 0,
  overflow: "hidden",
  scale: 0.8,
  width: 0,
} as const;

const PILL_SHOWN = {
  marginInlineEnd: "0rem",
  opacity: 1,
  scale: 1,
  transitionEnd: { overflow: "visible" },
  width: "auto",
} as const;

const PILL_ENTER_TRANSITION = {
  default: { bounce: 0, duration: 0.32, type: "spring" },
  opacity: { duration: 0.16, ease: "easeOut" },
  scale: { bounce: 0, duration: 0.32, type: "spring" },
} as const;

const PILL_EXIT_TRANSITION = {
  default: { bounce: 0, duration: 0.24, type: "spring" },
  opacity: { duration: 0.12, ease: "easeOut" },
  scale: { duration: 0.16, ease: "easeOut" },
} as const;

const useToggle = (
  target: ContentTarget,
  viewerId: null | number,
  maxPerItem: null | number,
) => {
  const queryClient = useQueryClient();
  const t = useTranslations("core.reactions");
  const format = useFormatter();
  const locale = useLocale();
  const key = reactionSummaryQueryKey(target, viewerId);

  return useMutation({
    mutationFn: async ({ code, remove }: { code: string; remove: boolean }) =>
      await toggleReaction(target, { code, remove }),
    onMutate: async ({ code }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ReactionSummary>(key);
      if (previous) {
        queryClient.setQueryData(
          key,
          optimisticToggle(previous, code, maxPerItem),
        );
      }

      return { previous };
    },
    onError: (error, { code }, context) => {
      const previous = context?.previous;
      if (previous) {
        queryClient.setQueryData<ReactionSummary>(key, current =>
          current && current.seq > previous.seq
            ? { ...current, viewer: previous.viewer }
            : previous,
        );
      }
      const catalog = queryClient.getQueryData(
        reactionsCatalogQueryOptions(viewerId).queryKey,
      );
      const item = catalog?.items.find(entry => entry.code === code);
      const reaction = item ? reactionTitle(item, locale) : code;
      const errorCode =
        error instanceof ReactionsRequestError && isToastErrorCode(error.code)
          ? error.code
          : null;
      const time =
        error instanceof ReactionsRequestError && error.resetsAt
          ? format.relativeTime(new Date(error.resetsAt))
          : "";

      toast.error(t("errors.title"), {
        description: errorCode
          ? t(`errors.${errorCode}`, { reaction, time })
          : t("errors.generic"),
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: [...REACTIONS_QUERY_ROOT, "catalog"],
      });
    },
    onSuccess: summary => {
      queryClient.setQueryData<ReactionSummary>(key, current =>
        current && current.seq > summary.seq
          ? { ...current, viewer: summary.viewer }
          : summary,
      );
      void queryClient.invalidateQueries({
        queryKey: [
          ...REACTIONS_QUERY_ROOT,
          "users",
          target.pluginId,
          target.type,
          target.id,
        ],
      });
    },
  });
};

const usePopWhenChosen = (
  icon: React.RefObject<HTMLSpanElement | null>,
  mine: boolean,
  flying: boolean,
) => {
  const wasMine = React.useRef(mine);

  React.useLayoutEffect(() => {
    const chosenNow = mine && !wasMine.current;
    wasMine.current = mine;
    if (chosenNow && !flying) popReactionIcon(icon.current);
  }, [flying, icon, mine]);
};

/** A guest only sees the count: the pill can't be pressed. */
const GuestReactionPill = ({
  count,
  formatter,
  item,
  label,
}: {
  count: number;
  formatter: Intl.NumberFormat;
  item: ReactionCatalogItem;
  label: string;
}) => (
  <span
    className={cn(
      buttonVariants({ size: "xs", variant: "outline" }),
      "text-muted-foreground pointer-events-none h-7 gap-1 rounded-full px-2 tabular-nums",
    )}
  >
    <span className="sr-only">{label}</span>
    <span aria-hidden="true" className="inline-flex">
      <ReactionIcon reaction={item} />
    </span>
    <SlidingNumber
      aria-hidden="true"
      className="text-xs font-medium"
      formatter={formatter}
      value={count}
    />
  </span>
);

/** Whether the viewer may still use this reaction, or take it back. */
const canPressReaction = (item: ReactionCatalogItem, mine: boolean) =>
  mine || (item.usable && item.remainingToday !== 0);

/**
 * One reaction's pill. It toggles the reaction when the viewer may press it
 * and opens "who reacted" when a member may not. A guest only sees the count.
 */
const ReactionPill = ({
  busy,
  canAct,
  count,
  flying,
  item,
  mine,
  onPick,
  onShowWho,
  signedIn,
  target,
  total,
}: {
  busy: boolean;
  canAct: boolean;
  count: number;
  flying: boolean;
  item: ReactionCatalogItem;
  mine: boolean;
  onPick: () => void;
  onShowWho: () => void;
  signedIn: boolean;
  target: ContentTarget;
  total: number;
}) => {
  const t = useTranslations("core.reactions");
  const locale = useLocale();
  const title = reactionTitle(item, locale);
  const label = t(mine ? "pill_mine" : "pill", { count, reaction: title });
  const opensWho = signedIn && !(canAct && canPressReaction(item, mine));
  const iconRef = React.useRef<HTMLSpanElement>(null);
  const formatter = countFormatter(locale, count >= 1000);
  usePopWhenChosen(iconRef, mine, flying);

  if (!signedIn) {
    return (
      <GuestReactionPill
        count={count}
        formatter={formatter}
        item={item}
        label={label}
      />
    );
  }

  const press = opensWho
    ? {
        "aria-haspopup": "dialog" as const,
        "aria-label": `${label}, ${t("pill_hint_who", { reaction: title })}`,
        disabled: false,
        onClick: onShowWho,
      }
    : {
        "aria-label": label,
        "aria-pressed": mine,
        disabled: busy,
        onClick: onPick,
      };
  const pill = (
    <Button
      {...press}
      className={cn(
        "h-7 gap-1 rounded-full px-2 tabular-nums",
        mine
          ? "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/15 aria-expanded:bg-primary/15 dark:border-primary/40 dark:bg-primary/10 dark:hover:bg-primary/15"
          : "text-muted-foreground",
      )}
      focusableWhenDisabled
      size="xs"
      variant="outline"
    >
      <span
        className={cn("inline-flex", flying && "invisible")}
        data-reaction-icon={item.code}
        ref={iconRef}
      >
        <ReactionIcon reaction={item} />
      </span>
      <SlidingNumber
        aria-hidden="true"
        className="text-xs font-medium"
        formatter={formatter}
        value={count}
      />
    </Button>
  );

  return (
    <ReactionPeek
      count={count}
      hint={opensWho || mine ? null : t("peek.hint_add")}
      onSeeAll={onShowWho}
      reaction={item}
      target={target}
      total={total}
      trigger={pill}
    />
  );
};

/**
 * The add-reaction button for a guest: the same size and place as the
 * picker's, leading to sign-in and back. The bar then has the same footprint
 * for everyone, so it doesn't collapse once the session turns out empty.
 */
const GuestReactLink = () => {
  const t = useTranslations("core.reactions");
  const returnTo = useRouterState({
    select: state => returnToFor(state.location),
  });

  return (
    <TooltipWithContent text={t("sign_in_to_react")}>
      <Link
        aria-label={t("sign_in_to_react")}
        className={cn(
          buttonVariants({ size: "icon-xs", variant: "ghost" }),
          "text-muted-foreground size-7 rounded-full",
        )}
        search={{ returnTo }}
        to={LOGIN_PATH}
      >
        <SmileyStickerIcon
          aria-hidden="true"
          className="size-4.5"
          weight="duotone"
        />
      </Link>
    </TooltipWithContent>
  );
};

const ReactionBarItems = ({
  catalog,
  guest,
  onWhoChange,
  pills,
  showPicker,
  signedIn,
  summary,
  target,
  toggle,
  who,
}: {
  catalog: ReactionsCatalog;
  /** Shows the guest's add-reaction link, which leads to sign-in. */
  guest: boolean;
  onWhoChange: (who: null | WhoState) => void;
  pills: { count: number; item: ReactionCatalogItem; position: number }[];
  showPicker: boolean;
  signedIn: boolean;
  summary: ReactionSummary;
  target: ContentTarget;
  toggle: ReturnType<typeof useToggle>;
  who: null | WhoState;
}) => {
  const t = useTranslations("core.reactions");
  const shouldReduceMotion = useReducedMotion();
  const isCoarsePointer = useCoarsePointer();
  const listRef = React.useRef<HTMLUListElement>(null);
  const pickerRef = React.useRef<HTMLButtonElement>(null);
  const [flight, setFlight] = React.useState<null | ReactionFlightPlan>(null);
  const codes = pills.map(({ item }) => item.code);
  const [slots, setSlots] = React.useState<readonly PillSlot[]>(() =>
    assignPillSlots([], codes),
  );
  const currentSlots = nextPillSlots(slots, codes);
  if (currentSlots !== slots) setSlots(currentSlots);
  const chosen = new Set(summary.viewer);
  const canAct = showPicker && signedIn;
  const busy = toggle.isPending;
  const flightReaction = flight
    ? catalog.items.find(item => item.code === flight.code)
    : undefined;
  const pillTransition = shouldReduceMotion
    ? { duration: 0 }
    : PILL_ENTER_TRANSITION;
  const pillExitTransition = shouldReduceMotion
    ? { duration: 0 }
    : PILL_EXIT_TRANSITION;

  const onPick = (code: string, origin: DOMRect | null = null) => {
    if (busy) return;
    const remove = chosen.has(code);
    if (origin && !remove && !shouldReduceMotion) {
      setFlight(current => ({
        code,
        from: origin,
        id: (current?.id ?? 0) + 1,
      }));
    }
    toggle.mutate({ code, remove });
  };

  return (
    <MotionFeatures>
      <ul
        aria-label={t("label")}
        className="flex flex-wrap items-center gap-1"
        ref={listRef}
      >
        <AnimatePresence initial={false}>
          {pills.map(({ count, item }, index) => (
            <m.li
              animate={PILL_SHOWN}
              className="flex origin-left"
              exit={{ ...PILL_HIDDEN, transition: pillExitTransition }}
              initial={PILL_HIDDEN}
              key={currentSlots[index]?.key ?? item.code}
              transition={pillTransition}
            >
              <ReactionPill
                busy={busy}
                canAct={canAct}
                count={count}
                flying={flight?.code === item.code}
                item={item}
                mine={chosen.has(item.code)}
                onPick={() => {
                  onPick(item.code);
                  // Taking back the last reaction removes this pill.
                  if (chosen.has(item.code) && count === 1)
                    pickerRef.current?.focus();
                }}
                onShowWho={() => {
                  onWhoChange({ filter: item.code, open: true });
                }}
                signedIn={signedIn}
                target={target}
                total={summary.total}
              />
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
      {flight && flightReaction ? (
        <ReactionFlight
          flight={flight}
          key={flight.id}
          list={listRef}
          onLand={() => {
            setFlight(null);
          }}
          reaction={flightReaction}
        />
      ) : null}
      {canAct ? (
        <ReactionPicker
          catalog={catalog}
          disabled={busy}
          onPick={onPick}
          summary={summary}
          triggerRef={pickerRef}
        />
      ) : guest ? (
        <GuestReactLink />
      ) : null}
      {/* On touch, tapping a pill reacts and the who-reacted hover card can't open. */}
      {isCoarsePointer && canAct && summary.total > 0 ? (
        <Button
          aria-haspopup="dialog"
          aria-label={t("peek.see_everyone")}
          className="text-muted-foreground size-7 rounded-full"
          onClick={() => {
            onWhoChange({ filter: null, open: true });
          }}
          size="icon-xs"
          variant="ghost"
        >
          <UsersIcon aria-hidden="true" className="size-4" weight="duotone" />
        </Button>
      ) : null}
      {who ? (
        <React.Suspense fallback={null}>
          <WhoReactedSheet
            catalog={catalog.items}
            counts={summary.counts}
            initialFilter={who.filter}
            onOpenChange={open => {
              if (!open) onWhoChange({ ...who, open: false });
            }}
            onOpenChangeComplete={open => {
              if (!open) onWhoChange(null);
            }}
            open={who.open}
            target={target}
            total={summary.total}
          />
        </React.Suspense>
      ) : null}
    </MotionFeatures>
  );
};

const useReactionBarQueries = (target: ContentTarget, enabled: boolean) => {
  const session = useSessionQuery();
  // A shared page starts without a session or reactions. Wait for the
  // session before loading private data under the viewer's key.
  const viewerId = session.isPending ? null : (session.data?.user?.id ?? null);
  const ready = enabled && !session.isPending;
  const catalog = useQuery({
    ...reactionsCatalogQueryOptions(viewerId),
    enabled: ready,
    placeholderData: keepPreviousData,
  });
  const summary = useQuery({
    ...reactionSummaryQueryOptions(target, viewerId),
    enabled: ready,
    placeholderData: keepPreviousData,
  });

  return {
    catalog,
    // Join once there is a snapshot to compare with the acknowledged sequence.
    joinsLive:
      enabled &&
      Boolean(catalog.data?.live) &&
      summary.isSuccess &&
      !summary.isPlaceholderData,
    summary,
    viewerId,
  };
};

/** The counts of reactions still in the catalog, in the catalog's order. */
const reactionPills = (
  items: readonly ReactionCatalogItem[],
  counts: ReactionSummary["counts"],
) => {
  const byCode = new Map(
    items.map((item, position) => [item.code, { item, position }]),
  );

  return counts
    .flatMap(({ code, count }) => {
      const entry = byCode.get(code);

      return entry ? [{ count, ...entry }] : [];
    })
    .toSorted((a, b) => a.position - b.position);
};

const ReactionBarInner = ({
  className,
  enabled = true,
  target,
}: ReactionBarProps) => {
  const t = useTranslations("core.reactions");
  // Every state below renders its root `div` here, so React keeps one element
  // for `useReactionsLive` to observe.
  const ref = React.useRef<HTMLDivElement>(null);
  const [who, setWho] = React.useState<null | WhoState>(null);
  const { catalog, joinsLive, summary, viewerId } = useReactionBarQueries(
    target,
    enabled,
  );
  const toggle = useToggle(target, viewerId, catalog.data?.maxPerItem ?? 1);
  useReactionsLive(target, ref, joinsLive);

  if (!enabled) return null;

  if (summary.isPending || catalog.isPending) {
    return (
      <div
        aria-busy="true"
        className={cn("flex items-center gap-1", className)}
        ref={ref}
      >
        <span className="sr-only" role="status">
          {t("label")}
        </span>
        <Skeleton className="h-7 w-12 rounded-full" />
        <Skeleton className="size-7 rounded-full" />
      </div>
    );
  }

  if (summary.isError || catalog.isError) {
    return (
      <div
        className={cn(
          "text-muted-foreground flex items-center gap-2 text-sm",
          className,
        )}
        ref={ref}
        role="alert"
      >
        <span>{t("load_error.title")}</span>
        <Button
          isLoading={summary.isFetching || catalog.isFetching}
          onClick={() => {
            void summary.refetch();
            void catalog.refetch();
          }}
          size="xs"
          variant="ghost"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {t("retry")}
        </Button>
      </div>
    );
  }

  const pills = reactionPills(catalog.data.items, summary.data.counts);
  const showPicker =
    viewerId !== null && summary.data.canReact && catalog.data.maxPerItem !== 0;
  // A guest's own cap is 0; any reaction on the site means signing in lets
  // them react.
  const guest = !catalog.data.signedIn && catalog.data.items.length > 0;
  if (pills.length === 0 && !showPicker && !guest) return null;

  return (
    <div
      aria-busy={toggle.isPending || summary.isFetching}
      className={cn("flex flex-wrap items-center gap-1", className)}
      ref={ref}
    >
      <ReactionBarItems
        catalog={catalog.data}
        guest={guest}
        onWhoChange={setWho}
        pills={pills}
        showPicker={showPicker}
        signedIn={viewerId !== null}
        summary={summary.data}
        target={target}
        toggle={toggle}
        who={who}
      />
    </div>
  );
};

/**
 * Reactions of one item: a pill per reaction with its count (pressed when the
 * viewer used it), a picker with the reactions the viewer's roles allow, and
 * "who reacted". Counts update live over the WebSocket while the bar is on
 * screen. Guests see the counts and, in the picker's place, a button that
 * leads to sign-in and back, so the bar is the same size for everyone; how
 * many reactions per item and per day is up to the viewer's roles.
 * Data is read per viewer: warm it with `queryReactions` in the route's
 * loader, or the bar starts as a skeleton.
 *
 * @example
 * ```tsx
 * import { contentTarget } from "@vitnode/core/content";
 * import { ReactionBar } from "@vitnode/core/tanstack/reactions";
 *
 * <ReactionBar target={contentTarget(manifest.id, articleContentType, item.id)} />;
 * ```
 */
export const ReactionBar = (props: ReactionBarProps) => (
  <React.Suspense fallback={null}>
    <RouteMessages namespaces={REACTIONS_NAMESPACES}>
      <ReactionBarInner {...props} />
    </RouteMessages>
  </React.Suspense>
);
