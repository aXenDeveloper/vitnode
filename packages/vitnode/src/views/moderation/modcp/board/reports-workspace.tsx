import { ArrowSquareOutIcon, XIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import type { ModcpBoardFilter } from "../modcp-query";
import type { BoardPerson } from "./board-moves";
import type { DockSnapshot } from "./dock-motion";

import { playDockMotion, snapshotDock } from "./dock-motion";
import { ModcpReportsBoard } from "./reports-board";

const ReportPreview = React.lazy(async () => import("./report-preview"));

const PreviewSkeleton = () => (
  <div className="flex flex-col gap-4 p-4">
    <Skeleton className="h-5 w-3/4" />
    <Skeleton className="h-12 w-full" />
    <Skeleton className="h-9 w-full" />
    <Skeleton className="h-32 w-full" />
  </div>
);

/** Keep the queue mounted and its scroll position intact while inspecting a report. */
export const ReportsWorkspace = ({
  filter,
  me,
}: {
  filter: ModcpBoardFilter;
  me: BoardPerson;
}) => {
  const t = useTranslations("core.moderation.modcp.detail");
  const global = useTranslations("core.global");
  const [exited, setExited] = React.useState(true);
  const [selected, setSelected] = React.useState<null | number>(null);
  const [docked, setDocked] = React.useState(false);
  const workspace = React.useRef<HTMLDivElement>(null);
  const pane = React.useRef<HTMLElement>(null);
  const last = useLastPresent(selected);
  const origin = React.useRef<HTMLAnchorElement | null>(null);
  const dockFrom = React.useRef<DockSnapshot | null>(null);
  // `isOpen` for `onSelect`, whose identity has to hold: a new callback would
  // re-render every card as the preview opens.
  const isOpenRef = React.useRef(false);
  const reduceMotion = useReducedMotion();
  const isOpen = selected !== null;

  React.useLayoutEffect(() => {
    playDockMotion(workspace.current, dockFrom.current, isOpen);
    dockFrom.current = null;
    isOpenRef.current = isOpen;
  }, [isOpen]);

  React.useEffect(() => {
    const node = workspace.current;
    if (!node) return;
    // Leave room for all three 13rem columns alongside the 20rem inspector.
    const observer = new ResizeObserver(([entry]) => {
      setDocked(
        entry.contentRect.width >=
          59 * parseFloat(getComputedStyle(document.documentElement).fontSize),
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const closeDock = () => {
    origin.current?.focus({ preventScroll: true });
    dockFrom.current = reduceMotion ? null : snapshotDock(workspace.current);
    setSelected(null);
  };

  const onEscape = React.useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      !document.querySelector(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
      )
    )
      closeDock();
  });

  React.useEffect(() => {
    if (!docked || !isOpen) return;
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [docked, isOpen]);

  const onSelect = React.useCallback(
    (id: number) => {
      origin.current =
        workspace.current?.querySelector<HTMLAnchorElement>(
          `[data-report-card="${id}"] a`,
        ) ?? null;
      // Switching reports moves nothing, so a snapshot would wait for the close
      // and play from a layout that is long gone.
      dockFrom.current =
        docked && !reduceMotion && !isOpenRef.current
          ? snapshotDock(workspace.current)
          : null;
      setExited(false);
      setSelected(id);
      if (docked) {
        requestAnimationFrame(() => {
          pane.current?.focus({ preventScroll: true });
        });
      }
    },
    [docked, reduceMotion],
  );

  const title = last === null ? null : t("title", { id: last });
  const link =
    last === null ? null : (
      <Button
        aria-label={t("preview.open")}
        nativeButton={false}
        render={<Link to={`/modcp/reports/${last}`} />}
        size="icon-sm"
        title={t("preview.open")}
        variant="ghost"
      >
        <ArrowSquareOutIcon aria-hidden weight="duotone" />
      </Button>
    );
  const preview =
    last === null ? null : (
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        key={last}
      >
        <React.Suspense fallback={<PreviewSkeleton />}>
          <ReportPreview
            id={last}
            pending={<PreviewSkeleton />}
            userId={me.id}
          />
        </React.Suspense>
      </div>
    );

  return (
    <div className="flex min-w-0 items-start" ref={workspace}>
      <div className="min-w-0 flex-1">
        <ModcpReportsBoard
          filter={filter}
          me={me}
          onSelect={onSelect}
          selectedId={selected ?? undefined}
        />
      </div>
      {docked ? (
        <div
          className="group/dock pointer-events-none sticky top-24 -ms-80 w-80 shrink-0 overflow-hidden data-open:pointer-events-auto data-open:ms-0"
          data-open={isOpen || undefined}
          inert={!isOpen}
        >
          <aside
            aria-label={title ?? undefined}
            className="ease-fluid flex max-h-[calc(100dvh-7rem)] w-80 translate-x-full flex-col ps-4 opacity-0 transition-[translate,opacity] duration-150 outline-none group-data-open/dock:translate-x-0 group-data-open/dock:opacity-100 group-data-open/dock:duration-200 motion-reduce:transition-opacity rtl:-translate-x-full rtl:group-data-open/dock:translate-x-0"
            onTransitionEnd={event => {
              if (
                event.target === event.currentTarget &&
                !isOpen &&
                event.propertyName === "opacity"
              )
                setExited(true);
            }}
            ref={pane}
            tabIndex={-1}
          >
            <div className="bg-card text-card-foreground flex min-h-0 flex-col overflow-hidden rounded-xl border">
              <header className="flex items-center gap-1 border-b py-1.5 ps-4 pe-2">
                <h2 className="flex-1 text-sm font-medium">{title}</h2>
                {link}
                <Button
                  aria-label={global("close")}
                  onClick={closeDock}
                  size="icon-sm"
                  variant="ghost"
                >
                  <XIcon aria-hidden />
                </Button>
              </header>
              {!exited && preview}
            </div>
          </aside>
        </div>
      ) : (
        <Sheet
          onOpenChange={open => {
            if (!open) setSelected(null);
          }}
          open={isOpen}
        >
          <SheetContent
            aria-describedby={undefined}
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-sm"
            finalFocus={origin}
          >
            <SheetHeader className="flex-row items-center gap-1 py-2">
              <SheetTitle className="flex-1 text-sm">{title}</SheetTitle>
              {link}
            </SheetHeader>
            {preview}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
};
