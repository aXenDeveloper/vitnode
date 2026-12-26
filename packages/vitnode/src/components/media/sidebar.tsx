import type { Icon } from "@phosphor-icons/react";
import type {
  MediaPage,
  MediaQuery,
  MediaFolder,
} from "@vitnode/api/lib/media-contract";

import {
  CaretRightIcon,
  ChartPieSliceIcon,
  ClockCounterClockwiseIcon,
  FileArchiveIcon,
  FileTextIcon,
  FilmStripIcon,
  FolderSimpleIcon,
  HardDrivesIcon,
  ImagesIcon,
  MusicNotesIcon,
  StackIcon,
  StarIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import React from "react";

import { Button } from "@/components/ui/button";

import type { Label } from "./labels";

import { useMediaText } from "./labels";
import { ancestors } from "./model";

export type Navigate = (query: MediaQuery) => void;
export type DropTarget = (
  folderId: number | null,
) => React.HTMLAttributes<HTMLElement>;

const sections: { label: Label; icon: Icon; where: MediaQuery }[] = [
  { label: "all", icon: StackIcon, where: { view: "all" } },
  {
    label: "recent",
    icon: ClockCounterClockwiseIcon,
    where: { view: "recent" },
  },
  { label: "favorites", icon: StarIcon, where: { view: "favorites" } },
  { label: "image", icon: ImagesIcon, where: { kind: "image" } },
  { label: "video", icon: FilmStripIcon, where: { kind: "video" } },
  { label: "audio", icon: MusicNotesIcon, where: { kind: "audio" } },
  { label: "document", icon: FileTextIcon, where: { kind: "document" } },
  { label: "archive", icon: FileArchiveIcon, where: { kind: "archive" } },
  { label: "trash", icon: TrashIcon, where: { view: "trash" } },
];

const sideClass =
  "flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary aria-current:font-medium data-[drag=true]:bg-primary/15 pointer-coarse:min-h-11";

export const Sidebar = ({
  data,
  where,
  browse,
  dropProps,
  picker,
  stats,
}: {
  data: MediaPage;
  where: MediaQuery;
  browse: Navigate;
  dropProps: DropTarget;
  picker: boolean;
  stats?: () => void;
}) => {
  const t = useMediaText();
  const [expanded, toggle] = React.useState<number[]>([]);
  const { maxTotalBytes } = data.policy;
  const path = ancestors(data.folders, where.folderId);
  const selected = where.kind ?? where.view ?? "all";
  const children = new Map<number | null, MediaFolder[]>();
  for (const folder of data.folders) {
    if (folder.trashedAt) continue;
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  }
  const tree = (parentId: number | null, depth = 0): React.ReactNode =>
    depth > 32
      ? null
      : children.get(parentId)?.map(folder => {
          const has = children.has(folder.id);
          const open =
            expanded.includes(folder.id) ||
            path.some(x => x.id === folder.id && folder.id !== where.folderId);
          return (
            <li key={folder.id}>
              <div
                className="flex items-center"
                style={{ paddingInlineStart: Math.min(depth, 5) * 10 }}
              >
                {has && (
                  <button
                    type="button"
                    className="hover:bg-muted cursor-pointer rounded py-2"
                    aria-label={folder.name}
                    aria-expanded={open}
                    onClick={() =>
                      toggle(prev =>
                        open
                          ? prev.filter(id => id !== folder.id)
                          : [...prev, folder.id],
                      )
                    }
                  >
                    <CaretRightIcon
                      aria-hidden
                      className={cn(
                        "size-3 motion-safe:transition-transform",
                        open && "rotate-90",
                      )}
                    />
                  </button>
                )}
                <button
                  type="button"
                  className={cn(sideClass, has && "ps-1")}
                  aria-current={where.folderId === folder.id || undefined}
                  onClick={() =>
                    browse({ view: "folder", folderId: folder.id })
                  }
                  {...dropProps(folder.id)}
                >
                  <FolderSimpleIcon
                    className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden
                    weight="duotone"
                  />
                  <span className="truncate" title={folder.name}>
                    {folder.name}
                  </span>
                </button>
              </div>
              {open && has && <ul>{tree(folder.id, depth + 1)}</ul>}
            </li>
          );
        });
  return (
    <aside className="bg-muted/25 flex min-h-0 min-w-0 flex-col gap-3 p-3">
      <nav
        aria-label={t("browse")}
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto overscroll-contain"
      >
        {sections
          .filter(row => !picker || row.label !== "trash")
          .map(({ label, icon: Glyph, where: next }) => (
            <button
              key={label}
              type="button"
              className={sideClass}
              aria-current={label === selected || undefined}
              onClick={() => browse(next)}
              {...(label === "all" ? dropProps(null) : {})}
            >
              <Glyph
                aria-hidden
                weight="duotone"
                className="size-4.5 shrink-0"
              />
              {t(label)}
            </button>
          ))}
        <div className="mt-2 border-t pt-2">
          <button
            type="button"
            {...dropProps(null)}
            className={cn(
              sideClass,
              "text-muted-foreground text-xs font-semibold tracking-wide uppercase",
            )}
            aria-current={
              (where.view === "folder" && !where.folderId) || undefined
            }
            onClick={() => browse({ view: "folder" })}
          >
            {t("folders")}
          </button>
          <ul>{tree(null)}</ul>
        </div>
      </nav>
      {!picker && (
        <div className="flex flex-col gap-2 border-t px-2 pt-3">
          <div className="flex items-center gap-2 text-sm">
            <HardDrivesIcon aria-hidden className="size-4" weight="duotone" />
            {t("storage")}
            {stats && (
              <Button
                aria-label={t("stats")}
                title={t("stats")}
                className="ms-auto"
                size="icon-sm"
                variant="ghost"
                type="button"
                onClick={stats}
              >
                <ChartPieSliceIcon weight="duotone" aria-hidden />
              </Button>
            )}
          </div>
          {!!maxTotalBytes && (
            <progress
              aria-label={t("storage")}
              max={maxTotalBytes}
              value={Math.min(maxTotalBytes, data.usedBytes)}
              className="accent-primary h-1.5 w-full overflow-hidden rounded-full"
            />
          )}
          <div className="text-muted-foreground text-xs tabular-nums">
            {formatBytes(data.usedBytes)}
            {maxTotalBytes ? " / " + formatBytes(maxTotalBytes) : ""}
          </div>
        </div>
      )}
    </aside>
  );
};

export const FolderColumns = ({
  data,
  browse,
  where,
  dropProps,
}: {
  data: MediaPage;
  browse: Navigate;
  where: MediaQuery;
  dropProps: DropTarget;
}) => {
  const trail = ancestors(data.folders, where.folderId);
  // Only render the last two parent levels so deep paths never squeeze the file list.
  const levels = trail.length ? trail.slice(-2) : [null];
  return (
    <>
      {levels.map((level, index) => (
        <div
          className={cn(
            "w-40 shrink-0 overflow-auto border-e p-2",
            levels.length > 1 && index === 0
              ? "hidden @5xl/media:block"
              : "hidden @2xl/media:block",
          )}
          key={level?.id ?? 0}
        >
          {data.folders
            .filter(
              folder =>
                !folder.trashedAt &&
                folder.parentId === (level?.parentId ?? null),
            )
            .map(folder => (
              <button
                aria-current={level?.id === folder.id || undefined}
                key={folder.id}
                className={sideClass}
                onClick={() => browse({ view: "folder", folderId: folder.id })}
                type="button"
                {...dropProps(folder.id)}
              >
                <FolderSimpleIcon
                  weight="duotone"
                  aria-hidden
                  className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
                />
                <span className="truncate">{folder.name}</span>
                <CaretRightIcon
                  aria-hidden
                  className="ms-auto size-3 shrink-0"
                />
              </button>
            ))}
        </div>
      ))}
    </>
  );
};
