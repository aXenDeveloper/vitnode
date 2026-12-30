import {
  ArrowSquareOutIcon,
  ArrowRightIcon,
  LockIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import {
  Card,
  CardHeader,
  CardIcon,
  CardTitle,
  CardContent,
} from "@vitnode/core/components/ui/card";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { ForumTreeNode } from "./forum-cover";
import type { ForumTreeStats } from "./forum-data";

import { forumColor } from "./forum-cover";
import { forumDescription } from "./forum-description";
import { forumHref } from "./forum-links";
import { forumRedirect } from "./forum-redirect";
import { ForumTreeCard } from "./forum-tree-card";
import { ForumIcon } from "./forum-ui";

/** The first hover waits this long before the card opens. */
const OPEN_DELAY = 250;
/** After the card closes, the next hover within this window opens it at once. */
const SKIP_DELAY = 300;
/** Leaving the tree closes the card this much later; coming back keeps it. */
const CLOSE_DELAY = 150;
/** A row crossed on the way to the card takes over only if the pointer rests. */
const AIM_DELAY = 150;
const SPRING = { type: "spring", visualDuration: 0.28, bounce: 0.12 } as const;

/** `null` when the counts could not be loaded. */
type Stats = null | ReadonlyMap<number, ForumTreeStats>;

interface Point {
  x: number;
  y: number;
}

interface Highlight {
  color: string;
  height: number;
  id: number;
  /** Keyboard focus and the first hover jump instead of gliding. */
  instant: boolean;
  visible: boolean;
  width: number;
  x: number;
  y: number;
}

interface PreviewPosition {
  /** The first open and keyboard focus place the card without gliding. */
  instant: boolean;
  node: ForumTreeNode;
  y: number;
}

const cross = (a: Point, b: Point, c: Point) =>
  (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y);

const inTriangle = (p: Point, a: Point, b: Point, c: Point) => {
  const d1 = cross(p, a, b);
  const d2 = cross(p, b, c);
  const d3 = cross(p, c, a);

  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

const Rows = ({
  activeId,
  currentId,
  depth = 0,
  nodes,
  onShow,
  stats,
}: {
  activeId: null | number;
  currentId?: number;
  depth?: number;
  nodes: ForumTreeNode[];
  onShow: (
    element: HTMLElement,
    node: ForumTreeNode,
    keyboard: boolean,
  ) => void;
  stats: Stats;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const format = useFormatter();
  const locale = useLocale();
  const global = useTranslations("core.global");

  return (
    <ul className="flex flex-col gap-0.5">
      {nodes.map(node => {
        const destination = forumRedirect(node, locale);
        const { addresses, excerpt } = forumDescription(
          node.access.canRead ? node.metadata.description : null,
        );
        return (
          <li className="flex flex-col gap-0.5" key={node.id}>
            <div
              className="group/row relative min-w-0"
              data-active={activeId === node.id ? "" : undefined}
              onFocus={event => {
                onShow(
                  event.currentTarget,
                  node,
                  event.target.matches(":focus-visible"),
                );
              }}
              onPointerEnter={event => {
                if (event.pointerType === "mouse") {
                  onShow(event.currentTarget, node, false);
                }
              }}
            >
              <HrefLink
                aria-current={currentId === node.id ? "page" : undefined}
                className="focus-visible:ring-ring aria-[current=page]:bg-muted flex min-h-11 touch-manipulation items-center gap-3 rounded-lg p-2 group-data-active/row:bg-transparent! focus-visible:ring-2 focus-visible:outline-none lg:min-h-0"
                href={destination ?? forumHref(node.slug)}
              >
                <ForumIcon
                  className={cn(
                    "transition-transform duration-200 ease-out group-data-active/row:scale-110 motion-reduce:transition-none motion-reduce:group-data-active/row:scale-100",
                    depth === 0 ? "size-8" : "size-6",
                    excerpt && "self-start",
                  )}
                  color={node.metadata.color}
                  icon={node.metadata.icon}
                  {...sharedItemPart(forumHref(node.slug), "avatar")}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="text-foreground min-w-0 flex-1 text-sm font-medium wrap-anywhere">
                      <span {...sharedItemPart(forumHref(node.slug), "title")}>
                        {node.name}
                      </span>
                    </span>
                    {destination ? (
                      <ArrowSquareOutIcon
                        className="text-muted-foreground size-4"
                        aria-label={t("redirect", { destination })}
                        role="img"
                      />
                    ) : node.access.canRead ? (
                      // The count rolls out and an arrow rolls in on the active row.
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center justify-items-end overflow-hidden text-xs tabular-nums">
                        <span className="text-muted-foreground col-start-1 row-start-1 transition-[translate,opacity] duration-150 ease-out group-data-active/row:-translate-y-3 group-data-active/row:opacity-0 motion-reduce:translate-y-0!">
                          {stats ? (
                            <>
                              <span className="sr-only">
                                {t("stats.topics")}:{" "}
                              </span>
                              {format.number(
                                stats.get(node.id)?.topicCount ?? 0,
                              )}
                            </>
                          ) : null}
                        </span>
                        <ArrowRightIcon
                          aria-hidden="true"
                          className="text-foreground col-start-1 row-start-1 size-4 translate-y-3 opacity-0 transition-[translate,opacity] duration-150 ease-out group-data-active/row:translate-y-0 group-data-active/row:opacity-100 motion-reduce:translate-y-0!"
                        />
                      </span>
                    ) : (
                      <LockIcon
                        aria-label={t("members_only")}
                        className="text-muted-foreground size-3.5"
                        role="img"
                        weight="duotone"
                      />
                    )}
                  </span>
                  {excerpt && (
                    <span className="text-muted-foreground truncate text-sm leading-relaxed">
                      {excerpt}
                    </span>
                  )}
                </span>
              </HrefLink>
              {addresses.length > 0 && (
                <div
                  className={cn(
                    "flex min-w-0 flex-col items-start pb-1",
                    depth ? "ps-9" : "ps-11",
                  )}
                >
                  {addresses.map(address => (
                    <CopyButton
                      animation="icon"
                      aria-label={global("copy") + " " + address}
                      className="text-muted-foreground hover:text-foreground h-auto min-h-11 max-w-full flex-row-reverse justify-start gap-2 px-2 py-1 text-start whitespace-normal lg:pointer-fine:min-h-8 [&_svg]:size-3.5"
                      content={address}
                      key={address}
                      variant="ghost"
                    >
                      <bdi
                        className="min-w-0 font-mono text-sm leading-snug wrap-anywhere tabular-nums"
                        dir="ltr"
                      >
                        {address}
                      </bdi>
                    </CopyButton>
                  ))}
                </div>
              )}
            </div>
            {node.children.length > 0 ? (
              <div className="border-border ms-6 border-s ps-2">
                <Rows
                  activeId={activeId}
                  currentId={currentId}
                  depth={depth + 1}
                  nodes={node.children}
                  onShow={onShow}
                  stats={stats}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

/**
 * The `/forum` sidebar's forum tree. One highlight glides between rows in
 * each forum's color; resting on a forum (or focusing it) opens a card beside
 * the sidebar with its cover, counts, last post, subforums and New topic. The
 * pointer can travel to the card across other rows without switching forums,
 * and Escape closes it. Each name and its one-line description share a link.
 * Server addresses have separate copy buttons inside the row highlight.
 */
export const ForumTree = ({
  currentId,
  labelledBy,
  nodes,
  stats,
}: {
  /** The forum whose page this is; its row is marked as the current one. */
  currentId?: number;
  /** The id of the heading that names the tree. */
  labelledBy: string;
  nodes: ForumTreeNode[];
  stats: Stats;
}) => {
  const navRef = React.useRef<HTMLElement>(null);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [highlight, setHighlight] = React.useState<Highlight | null>(null);
  const [card, setCard] = React.useState<PreviewPosition | null>(null);
  const [open, setOpen] = React.useState(false);
  const openRef = React.useRef(false);
  const openTimer = React.useRef<number>(undefined);
  const closeTimer = React.useRef<number>(undefined);
  const closedAt = React.useRef(0);
  // Safe triangle: where the pointer last was on the active row, where it is
  // now, and the row it crossed while heading for the card.
  const activeRow = React.useRef<HTMLElement | null>(null);
  const anchor = React.useRef<null | Point>(null);
  const pointer = React.useRef<Point>({ x: 0, y: 0 });
  const pending = React.useRef<null | {
    element: HTMLElement;
    node: ForumTreeNode;
  }>(null);
  const pendingTimer = React.useRef<number>(undefined);

  const setCardOpen = (next: boolean) => {
    openRef.current = next;
    setOpen(next);
  };

  const closeCard = () => {
    window.clearTimeout(openTimer.current);
    if (openRef.current) closedAt.current = performance.now();
    setCardOpen(false);
  };

  const cancelPending = () => {
    window.clearTimeout(pendingTimer.current);
    pending.current = null;
  };

  /** Is the pointer on its way from the active row to the open card? */
  const aimingAtCard = () => {
    const box = cardRef.current?.getBoundingClientRect();
    if (!openRef.current || !anchor.current || !box) return false;

    return inTriangle(
      pointer.current,
      anchor.current,
      { x: box.right, y: box.top - 8 },
      { x: box.right, y: box.bottom + 8 },
    );
  };

  const apply = (
    element: HTMLElement,
    node: ForumTreeNode,
    keyboard: boolean,
  ) => {
    const nav = navRef.current;
    if (!nav) return;
    cancelPending();
    activeRow.current = element;
    anchor.current = keyboard ? null : pointer.current;
    const box = nav.getBoundingClientRect();
    const row = element.getBoundingClientRect();
    const y = row.top - box.top;
    setHighlight(previous => ({
      color: forumColor(node),
      height: row.height,
      id: node.id,
      instant: keyboard || !previous?.visible,
      visible: true,
      width: row.width,
      x: row.left - box.left,
      y,
    }));

    window.clearTimeout(openTimer.current);
    const wasOpen = openRef.current;
    const warm = performance.now() - closedAt.current < SKIP_DELAY;
    if (wasOpen || keyboard || warm) {
      setCard({ instant: keyboard || !wasOpen, node, y });
      setCardOpen(true);

      return;
    }
    openTimer.current = window.setTimeout(() => {
      setCard({ instant: true, node, y });
      setCardOpen(true);
    }, OPEN_DELAY);
  };

  const show = (
    element: HTMLElement,
    node: ForumTreeNode,
    keyboard: boolean,
  ) => {
    if (!window.matchMedia("(width >= 64rem)").matches) return;
    if (!keyboard && aimingAtCard()) {
      pending.current = { element, node };
      window.clearTimeout(pendingTimer.current);
      pendingTimer.current = window.setTimeout(() => {
        const next = pending.current;
        if (next) apply(next.element, next.node, false);
      }, AIM_DELAY);

      return;
    }
    apply(element, node, keyboard);
  };

  const hide = () => {
    cancelPending();
    activeRow.current = null;
    anchor.current = null;
    setHighlight(previous => previous && { ...previous, visible: false });
    closeCard();
  };

  React.useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
      window.clearTimeout(pendingTimer.current);
    },
    [],
  );

  // Escape closes the card for mouse users too, whose focus is not in the tree.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.clearTimeout(openTimer.current);
      closedAt.current = performance.now();
      openRef.current = false;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const jump = !highlight || highlight.instant || reduce;
  const cardJump = !card || card.instant || reduce;

  return (
    <MotionFeatures>
      <nav
        aria-labelledby={labelledBy}
        className="relative isolate"
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) hide();
        }}
        onPointerEnter={() => {
          window.clearTimeout(closeTimer.current);
        }}
        onPointerLeave={event => {
          if (event.pointerType !== "mouse") return;
          window.clearTimeout(closeTimer.current);
          closeTimer.current = window.setTimeout(hide, CLOSE_DELAY);
        }}
        onPointerMove={event => {
          pointer.current = { x: event.clientX, y: event.clientY };
          if (activeRow.current?.contains(event.target as Node)) {
            anchor.current = pointer.current;
          }
          // Left the path to the card: the crossed row takes over now.
          const next = pending.current;
          if (next && !aimingAtCard()) apply(next.element, next.node, false);
        }}
        ref={navRef}
      >
        <m.span
          animate={{
            height: highlight?.height ?? 0,
            opacity: highlight?.visible ? 1 : 0,
            width: highlight?.width ?? 0,
            x: highlight?.x ?? 0,
            y: highlight?.y ?? 0,
          }}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 -z-10 rounded-lg transition-colors duration-200 ease-out"
          initial={false}
          style={{
            backgroundColor: highlight
              ? `color-mix(in oklch, ${highlight.color} 12%, transparent)`
              : undefined,
          }}
          transition={
            jump
              ? { default: { duration: 0 }, opacity: { duration: 0.15 } }
              : { default: SPRING, opacity: { duration: 0.15 } }
          }
        >
          <span
            className="absolute top-1/2 left-0 h-4 w-1 -translate-y-1/2 rounded-full transition-colors duration-200 ease-out"
            style={{ backgroundColor: highlight?.color }}
          />
        </m.span>

        <Rows
          activeId={highlight?.visible ? highlight.id : null}
          currentId={currentId}
          nodes={nodes}
          onShow={show}
          stats={stats}
        />

        {/* Beside the sidebar, over the feed's edge. Its transparent end
            padding bridges the gap, so the pointer never leaves the tree on the
            way in. */}
        <m.div
          animate={{
            opacity: open ? 1 : 0,
            scale: open || reduce ? 1 : 0.97,
            y: (card?.y ?? 0) - 8,
          }}
          className="absolute top-0 right-full hidden w-[22.5rem] origin-top-right pe-5 lg:block"
          inert={!open}
          initial={false}
          onPointerEnter={cancelPending}
          style={{ pointerEvents: open ? "auto" : "none" }}
          transition={{
            opacity: { duration: 0.15, ease: "easeOut" },
            scale: { duration: 0.15, ease: "easeOut" },
            y: cardJump ? { duration: 0 } : SPRING,
          }}
        >
          <div
            className="bg-popover text-popover-foreground overflow-hidden rounded-2xl shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_6px_rgb(0_0_0/0.06),0_16px_40px_-12px_rgb(0_0_0/0.18)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
            ref={cardRef}
          >
            {card ? (
              <ForumTreeCard
                color={forumColor(card.node)}
                key={card.node.id}
                node={card.node}
                stats={stats}
              />
            ) : null}
          </div>
        </m.div>
      </nav>
    </MotionFeatures>
  );
};

/** The directory stays unclipped so a forum preview can open beside it. */
export const ForumDirectory = ({
  className,
  currentId,
  nodes,
  stats,
  title,
}: {
  className?: string;
  /** The forum whose page this is; its row is marked as the current one. */
  currentId?: number;
  nodes: ForumTreeNode[];
  stats: Stats;
  title: string;
}) => (
  <Card className={className} render={<section />} size="sm">
    <CardHeader>
      <CardIcon>
        <TreeStructureIcon aria-hidden="true" weight="duotone" />
      </CardIcon>
      <CardTitle render={<h2 id="forum-tree" />}>{title}</CardTitle>
    </CardHeader>
    <CardContent className="p-1">
      <ForumTree
        currentId={currentId}
        labelledBy="forum-tree"
        nodes={nodes}
        stats={stats}
      />
    </CardContent>
  </Card>
);
