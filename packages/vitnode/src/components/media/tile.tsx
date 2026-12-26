import type { Icon } from "@phosphor-icons/react";
import type { MediaFolder } from "@vitnode/api/lib/media-contract";

import {
  CaretRightIcon,
  CheckCircleIcon,
  FileArchiveIcon,
  FileAudioIcon,
  FileIcon,
  FileImageIcon,
  FilePdfIcon,
  FileVideoIcon,
  FolderSimpleIcon,
  LockSimpleIcon,
  StarIcon,
} from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";

import type { Label } from "./labels";
import type { Item, Layout } from "./model";

import { useMediaText } from "./labels";
import { isFolder, itemKey } from "./model";

export interface FinderAction {
  name: Label;
  icon: Icon;
  run: () => void;
  destructive?: boolean;
}

const fileIcon = (item: Item): [Icon, string] => {
  if (isFolder(item))
    return [FolderSimpleIcon, "text-sky-600 dark:text-sky-400"];
  const mime = item.mimeType ?? "";
  if (mime.startsWith("image/"))
    return [FileImageIcon, "text-emerald-600 dark:text-emerald-400"];
  if (mime.startsWith("video/"))
    return [FileVideoIcon, "text-sky-600 dark:text-sky-400"];
  if (mime.startsWith("audio/"))
    return [FileAudioIcon, "text-amber-600 dark:text-amber-400"];
  if (mime === "application/pdf")
    return [FilePdfIcon, "text-red-600 dark:text-red-400"];
  if (/zip|archive|compressed|tar/.test(mime))
    return [FileArchiveIcon, "text-amber-600 dark:text-amber-400"];
  return [FileIcon, "text-muted-foreground"];
};

export const Thumbnail = ({
  item,
  small = false,
}: {
  item: Item;
  small?: boolean;
}) => {
  const [Glyph, color] = fileIcon(item);
  const [failed, setFailed] = React.useState<string>();
  if (
    !isFolder(item) &&
    item.url &&
    item.url !== failed &&
    item.mimeType?.startsWith("image/")
  ) {
    return (
      <img
        alt=""
        className="size-full rounded-lg object-cover"
        decoding="async"
        draggable={false}
        loading="lazy"
        onError={() => setFailed(item.url ?? undefined)}
        src={item.url}
      />
    );
  }
  return (
    <Glyph
      aria-hidden
      className={cn(small ? "size-7" : "size-3/5 max-h-20", color)}
      weight="duotone"
    />
  );
};

export const MediaTile = ({
  item,
  layout,
  selected,
  focusable,
  onSelect,
  onOpen,
  onDrag,
  dropProps,
  actions,
}: {
  item: Item;
  layout: Layout;
  selected: boolean;
  focusable: boolean;
  onSelect: (event: React.MouseEvent) => void;
  onOpen: () => void;
  onDrag?: (event: React.DragEvent) => void;
  dropProps: (id: MediaFolder["parentId"]) => React.HTMLAttributes<HTMLElement>;
  actions: () => FinderAction[];
}) => {
  const t = useMediaText();
  const locale = useLocale();
  const [open, setOpen] = React.useState(false);
  const grid = layout === "grid";
  const folder = isFolder(item);
  const secondary = folder ? t("folder") : formatBytes(item.size);
  const menu = open ? actions() : [];
  const row = (
    <ContextMenuTrigger
      {...(folder ? dropProps(item.id) : {})}
      aria-label={item.name}
      aria-selected={selected}
      className={cn(
        "group hover:bg-muted/70 active:bg-muted relative flex min-w-0 cursor-default items-center gap-2 rounded-xl border border-transparent text-sm motion-safe:transition-colors",
        grid ? "flex-col p-2 text-center" : "px-2 py-1.5 text-start",
        (selected || open) &&
          "border-primary/40 bg-primary/10 hover:bg-primary/15",
        "data-[drag=true]:border-primary data-[drag=true]:bg-primary/15",
      )}
      data-media-item={itemKey(item)}
      draggable={!!onDrag}
      onClick={onSelect}
      onDoubleClick={onOpen}
      onDragStart={onDrag}
      role="option"
      tabIndex={focusable ? 0 : -1}
      title={item.name}
    >
      <span
        className={cn(
          "relative flex shrink-0 items-center justify-center rounded-lg",
          grid ? "aspect-4/3 w-full" : "size-8",
          !folder && "bg-muted/65",
        )}
      >
        <Thumbnail item={item} small={!grid} />
        {selected && grid && (
          <CheckCircleIcon
            aria-hidden
            className="bg-background text-primary absolute start-1 top-1 size-5 rounded-full"
            weight="fill"
          />
        )}
      </span>
      <span className={cn("min-w-0", grid ? "w-full" : "flex-1")}>
        <span className="flex items-center gap-1">
          <span className={cn("truncate font-medium", grid && "mx-auto")}>
            {item.name}
          </span>
          {!folder && item.favorite && (
            <StarIcon
              aria-hidden
              className="size-3.5 shrink-0 text-amber-500"
              weight="fill"
            />
          )}
          {!folder && item.visibility === "private" && (
            <LockSimpleIcon
              aria-label={t("private")}
              className="text-muted-foreground size-3.5 shrink-0"
              weight="duotone"
            />
          )}
        </span>
        {grid && (
          <span className="text-muted-foreground block truncate text-xs leading-5">
            {secondary}
          </span>
        )}
      </span>
      {!grid && (
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {secondary}
        </span>
      )}
      {!grid && layout === "list" && (
        <span className="text-muted-foreground hidden w-28 truncate text-end text-xs @3xl/media:block">
          {!folder && new Date(item.createdAt).toLocaleDateString(locale)}
        </span>
      )}
      {!grid && folder && (
        <CaretRightIcon aria-hidden className="size-4 shrink-0" />
      )}
      {!grid && !folder && <span className="size-4" />}
    </ContextMenuTrigger>
  );
  return (
    <ContextMenu onOpenChange={setOpen}>
      {row}
      {open && (
        <ContextMenuContent className="max-h-[min(70dvh,26rem)] overflow-auto">
          {menu.map(({ name, icon: Glyph, run, destructive }) => (
            <ContextMenuItem
              key={name}
              onClick={run}
              variant={destructive ? "destructive" : "default"}
            >
              <Glyph aria-hidden weight="duotone" />
              {t(name)}
            </ContextMenuItem>
          ))}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
};
