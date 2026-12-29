import type {
  MediaAction,
  MediaFile,
  MediaQuery,
} from "@vitnode/api/lib/media-contract";

import {
  ArrowClockwiseIcon,
  ArrowUpIcon,
  ArrowUUpLeftIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChartPieSliceIcon,
  CheckIcon,
  ClipboardTextIcon,
  ColumnsIcon,
  CopyIcon,
  CropIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EyeIcon,
  FileArchiveIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  FolderSimpleIcon,
  FoldersIcon,
  GridFourIcon,
  InfoIcon,
  LinkSimpleIcon,
  ListIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  RowsIcon,
  ScissorsIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  SparkleIcon,
  StarIcon,
  SwapIcon,
  TagIcon,
  TrashIcon,
  UserSwitchIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";

import {
  MediaUploadControls,
  queueMediaUpload,
} from "@/components/media-upload/controls";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { Prompt } from "./inspector";
import type { Item, Layout, MediaPickerOptions } from "./model";
import type { DropTarget } from "./sidebar";
import type { FinderAction } from "./tile";

import { ChangeDialog, DetailsDialog } from "./inspector";
import { useMediaText } from "./labels";
import {
  ancestors,
  canSelect,
  changeSelection,
  idsOf,
  isFile,
  isFolder,
  itemKey,
  visibleFolders,
} from "./model";
import {
  downloadFile,
  expandSearch,
  mediaAction,
  MediaError,
  mediaPage,
} from "./requests";
import { FolderColumns, Sidebar } from "./sidebar";
import { MediaTile } from "./tile";

const QuickLook = React.lazy(async () => ({
  default: (await import("./quick-look")).QuickLook,
}));
const MediaStats = React.lazy(async () => ({
  default: (await import("./media-stats")).MediaStats,
}));

const gridOptions = [
  ["grid", GridFourIcon],
  ["list", RowsIcon],
  ["columns", ColumnsIcon],
] as const;
const orderOptions = ["createdAt", "name", "size", "mimeType"] as const;
const storageKey = "vitnode.media.layout";
const dndType = "application/x-vitnode-media";

const watchLayout = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
const readLayout = (): Layout => {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "list" || saved === "columns") return saved;
  } catch {
    /* Storage is optional. */
  }
  return "grid";
};
const useLayout = () => {
  const saved = React.useSyncExternalStore(
    watchLayout,
    readLayout,
    () => "grid" as const,
  );
  const [chosen, setChosen] = React.useState<Layout>();
  return [
    chosen ?? saved,
    (next: Layout) => {
      setChosen(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* Keep the in-memory preference. */
      }
    },
  ] as const;
};

const queryError = (error: unknown) => {
  if (error instanceof MediaError) {
    if (error.status === 409) return "blocked";
    if (error.status === 403) return "denied";
  }
  return "failed";
};

interface FinderProps {
  admin?: boolean;
  picker?: MediaPickerOptions;
  records?: () => void;
}

/** The Files workspace. The same browser runs in selection-only mode in an AutoForm. */
export const MediaFinder = ({
  admin = false,
  picker,
  records,
}: FinderProps) => {
  const t = useMediaText();
  const scope = React.useId();
  const client = useQueryClient();
  const root = React.useRef<HTMLDivElement>(null);
  const [clipboard, setClipboard] = React.useState<{
    items: Item[];
    cut: boolean;
  } | null>(null);
  const dragged = React.useRef<Item[]>([]);
  const [layout, setLayout] = useLayout();
  const [zoom, setZoom] = React.useState(136);
  const [history, setHistory] = React.useState<{
    pages: MediaQuery[];
    index: number;
  }>({ pages: [{ view: "all" }], index: 0 });
  const [sort, setSort] = React.useState<Pick<MediaQuery, "sort" | "order">>({
    sort: "createdAt",
    order: "desc",
  });
  const [text, setText] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [selected, select] = React.useState<Item[]>([]);
  const [prompt, ask] = React.useState<Prompt | null>(null);
  const [details, inspect] = React.useState<MediaFile | null>(null);
  const [look, preview] = React.useState<{
    file: MediaFile;
    edit?: boolean;
  } | null>(null);
  const [drawer, openDrawer] = React.useState(false);
  const [stats, showStats] = React.useState(false);
  const [undo, setUndo] = React.useState<MediaAction | null>(null);
  const [focused, focus] = React.useState("");
  const where = history.pages[history.index];
  const parentId = where.folderId ?? null;
  const trash = where.view === "trash";
  const limit = picker
    ? Math.max(0, Math.min(picker.maxFiles ?? 100, picker.multiple ? 100 : 1))
    : 100;
  const request: MediaQuery = {
    ...where,
    ...sort,
    page,
    ...(search ? { search } : {}),
    ...(picker
      ? {
          picker: "1",
          contentTypeId: picker.contentTypeId,
          purpose: picker.purpose,
        }
      : {}),
  };
  const query = useQuery({
    queryKey: ["media-library", admin, scope, request],
    queryFn: async ({ signal }) => mediaPage(admin, request, signal),
    gcTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const reload = React.useCallback(() => {
    void client.invalidateQueries({ queryKey: ["media-library", admin] });
    void client.invalidateQueries({
      queryKey: admin ? ["admin", "files"] : ["files", "user"],
    });
  }, [admin, client]);
  const { data } = query;
  const policy = data?.policy;
  const files =
    data?.files.filter(file => !picker || canSelect(file, picker)) ?? [];
  const folders = data ? visibleFolders(data.folders, request) : [];
  const visible: Item[] = [...folders, ...files];
  const trail = ancestors(data?.folders ?? [], parentId);
  const selectedKeys = new Set(selected.map(itemKey));
  const mutation = useMutation({
    mutationFn: async (action: MediaAction) => mediaAction(admin, action),
    retry: false,
  });
  const busy = mutation.isPending || query.isPlaceholderData;
  const currentFocus = visible.some(item => itemKey(item) === focused)
    ? focused
    : visible[0]
      ? itemKey(visible[0])
      : "";
  const activeTitle = where.kind ?? where.view ?? "all";
  const currentLook = look
    ? files.findIndex(file => file.id === look.file.id)
    : -1;
  const availability = policy?.upload && !picker && !trash;
  React.useEffect(() => {
    if (text.trim() === search) return;
    const timer = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
      if (!picker?.multiple) select([]);
    }, 250);
    return () => clearTimeout(timer);
  }, [text, search, picker?.multiple]);

  const clearView = () => {
    if (!picker?.multiple) select([]);
    setText("");
    setSearch("");
    setPage(1);
    openDrawer(false);
  };
  const browse = (next: MediaQuery) => {
    setHistory(prev => {
      const pages = [...prev.pages.slice(0, prev.index + 1), next].slice(-64);
      return { pages, index: pages.length - 1 };
    });
    clearView();
  };
  const step = (delta: number) => {
    setHistory(prev => ({
      ...prev,
      index: Math.max(0, Math.min(prev.pages.length - 1, prev.index + delta)),
    }));
    clearView();
  };
  const goUp = () => {
    if (!parentId) {
      step(-1);
      return;
    }
    const parent = trail.at(-2);
    browse(
      parent ? { view: "folder", folderId: parent.id } : { view: "folder" },
    );
  };
  const changePage = (next: number) => {
    setPage(next);
    if (!picker?.multiple) select([]);
  };
  const commit = async (action: MediaAction): Promise<boolean> => {
    if (busy) return false;
    try {
      const result = await mutation.mutateAsync(action);
      if (action.action === "trash" && policy?.restore)
        setUndo({ ...action, action: "restore" });
      else if (action.action === "move" && action.ids.length === 1) {
        const item = (action.folder ? data?.folders : data?.files)?.find(
          f => f.id === action.ids[0],
        );
        setUndo(
          item
            ? {
                ...action,
                parentId: isFolder(item) ? item.parentId : item.folderId,
              }
            : null,
        );
      } else if (action.action === "rename") {
        const original = (action.folder ? data?.folders : data?.files)?.find(
          f => f.id === action.id,
        );
        setUndo(original ? { ...action, name: original.name } : null);
      } else if (action.action === "createFolder" && policy?.remove)
        setUndo({ action: "trash", ids: [result.id], folder: true });
      else setUndo(null);
      if (action.action === "createFolder" && (!parentId || search))
        browse({ view: "folder", folderId: parentId ?? undefined });
      select([]);
      reload();
      toast.success(t("changed"));
      return true;
    } catch (error) {
      toast.error(t(queryError(error)));
      return false;
    }
  };
  const move = (items: Item[], target: number | null) => {
    if (
      !items.length ||
      !policy?.move ||
      (isFolder(items[0]) && !policy.folders) ||
      trash ||
      picker ||
      busy ||
      items.some(
        item =>
          isFolder(item) !== isFolder(items[0]) ||
          (isFolder(item) && item.id === target),
      )
    )
      return;
    void commit({
      action: "move",
      ids: idsOf(items),
      folder: isFolder(items[0]),
      parentId: target,
    });
  };
  const dropProps: DropTarget = id => ({
    onDragOver: event => {
      if (
        !event.dataTransfer.types.includes(dndType) ||
        !dragged.current.length
      )
        return;
      event.preventDefault();
      event.currentTarget.dataset.drag = "true";
      event.dataTransfer.dropEffect = "move";
    },
    onDragLeave: event => {
      delete event.currentTarget.dataset.drag;
    },
    onDrop: event => {
      if (!event.dataTransfer.types.includes(dndType)) return;
      event.preventDefault();
      delete event.currentTarget.dataset.drag;
      move(dragged.current, id);
      dragged.current = [];
    },
  });
  const fail = () => toast.error(t("failed"));
  const expand = useMutation({
    mutationFn: async (phrase: string) => expandSearch(admin, phrase),
    onSuccess: (terms, phrase) => {
      setText(current => (current === phrase ? terms : current));
    },
    onError: () => {
      fail();
    },
    retry: false,
  });
  const copy = (items: Item[], cut: boolean) => {
    setClipboard({ items, cut });
  };
  const paste = () => {
    const stored = clipboard;
    if (!stored || trash || picker) return;
    if (stored.cut) move(stored.items, parentId);
    else if (policy?.duplicate && policy.upload)
      void commit({ action: "duplicate", id: stored.items[0].id, parentId });
    setClipboard(null);
  };
  const open = (item: Item) => {
    if (trash || busy) return;
    if (isFolder(item)) {
      browse({ view: "folder", folderId: item.id });
      return;
    }
    if (picker) {
      if (!policy?.reuse || !limit) return;
      picker.onSelect(
        picker.multiple
          ? (selectedKeys.has(itemKey(item))
              ? selected
              : changeSelection(selected, item, "add", files, limit)
            ).filter(isFile)
          : [item],
      );
      return;
    }
    if (item.url) preview({ file: item });
    else inspect(item);
  };
  const chooseReplacement = (row: MediaFile) => {
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file)
        queueMediaUpload({
          admin,
          file,
          replaceId: row.id,
          folderId: row.folderId,
          onUploaded: reload,
        });
    };
    input.click();
  };
  const menuFor = (items: Item[]) => {
    const list: FinderAction[] = [];
    if (!policy || busy || !items.length) return list;
    const first = items[0];
    const folder = isFolder(first);
    const one = items.length === 1;
    const ids = idsOf(items);
    const action = (item: FinderAction) => list.push(item);
    if (trash) {
      if (folder && !policy.folders) return list;
      if (policy.restore)
        action({
          name: "restore",
          icon: ArrowUUpLeftIcon,
          run: () => void commit({ action: "restore", ids, folder }),
        });
      if (policy.purge)
        action({
          name: "purge",
          icon: TrashIcon,
          destructive: true,
          run: () => ask({ kind: "purge", items }),
        });
      return list;
    }
    if (one && folder)
      action({ name: "open", icon: FolderOpenIcon, run: () => open(first) });
    if (folder && !policy.folders) return list;
    if (one && !folder && first.url)
      action({
        name: "preview",
        icon: EyeIcon,
        run: () => preview({ file: first }),
      });
    if (picker) {
      if (!folder && policy.reuse && limit > 0)
        action({
          name: "add",
          icon: CheckIcon,
          run: () => picker.onSelect(items.filter(isFile)),
        });
      return list;
    }
    if (!folder) {
      const rows = items.filter(isFile);
      const value = rows.some(file => !file.favorite);
      action({
        name: value ? "favorite" : "unfavorite",
        icon: StarIcon,
        run: () => void commit({ action: "favorite", ids, value }),
      });
      if (one) {
        action({ name: "info", icon: InfoIcon, run: () => inspect(first) });
        if (first.url && (!admin || policy.reuse))
          action({
            name: "download",
            icon: DownloadSimpleIcon,
            run: () => void downloadFile(admin, first).catch(fail),
          });
        const url = first.url;
        if (first.visibility === "public" && url)
          action({
            name: "copyLink",
            icon: LinkSimpleIcon,
            run: () =>
              void navigator.clipboard
                .writeText(url)
                .then(() => toast.success(t("copied")))
                .catch(fail),
          });
        if (
          policy.upload &&
          policy.edit &&
          first.visibility === "public" &&
          first.url &&
          first.mimeType?.startsWith("image/")
        )
          action({
            name: "edit",
            icon: CropIcon,
            run: () => preview({ file: first, edit: true }),
          });
        if (first.tags.length)
          action({
            name: "similar",
            icon: MagnifyingGlassIcon,
            run: () => {
              browse({
                view: "all",
                kind: first.mimeType?.startsWith("image/")
                  ? "image"
                  : undefined,
              });
              setText(first.tags.slice(0, 8).join(" | ").slice(0, 255));
            },
          });
        if (policy.rename)
          action({
            name: "tags",
            icon: TagIcon,
            run: () => ask({ kind: "tags", items }),
          });
        if (policy.duplicate && policy.upload) {
          action({
            name: "duplicate",
            icon: CopyIcon,
            run: () =>
              void commit({
                action: "duplicate",
                id: first.id,
                parentId: first.folderId,
              }),
          });
          action({
            name: "copy",
            icon: ClipboardTextIcon,
            run: () => copy(items, false),
          });
        }
        if (policy.upload && policy.replace && first.replaceable)
          action({
            name: "replace",
            icon: SwapIcon,
            run: () => chooseReplacement(first),
          });
        if (
          policy.transfer &&
          first.visibility === "public" &&
          first.replaceable
        )
          action({
            name: "transfer",
            icon: UserSwitchIcon,
            run: () => ask({ kind: "transfer", items }),
          });
      }
      if (policy.zip && rows.every(file => file.url))
        action({
          name: "zip",
          icon: FileArchiveIcon,
          run: () =>
            void import("./download-zip")
              .then(async module => module.downloadZip(rows))
              .catch(fail),
        });
    }
    if (one && policy.rename)
      action({
        name: "rename",
        icon: PencilSimpleIcon,
        run: () => ask({ kind: "rename", items }),
      });
    if (policy.move) {
      action({ name: "cut", icon: ScissorsIcon, run: () => copy(items, true) });
      action({
        name: "move",
        icon: FoldersIcon,
        run: () => ask({ kind: "move", items }),
      });
    }
    if (policy.remove)
      action({
        name: "moveTrash",
        icon: TrashIcon,
        destructive: true,
        run: () => ask({ kind: "trash", items }),
      });
    return list;
  };
  const onSelect = (item: Item, event: React.MouseEvent) => {
    if (busy) return;
    focus(itemKey(item));
    if (
      isFolder(item) &&
      !trash &&
      (picker ||
        layout === "columns" ||
        window.matchMedia("(pointer: coarse)").matches) &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      open(item);
      return;
    }
    const sameType = visible.filter(v => isFolder(v) === isFolder(item));
    const previous = selected.filter(v => isFolder(v) === isFolder(item));
    const mode = event.shiftKey
      ? "range"
      : event.metaKey ||
          event.ctrlKey ||
          picker?.multiple ||
          window.matchMedia("(pointer: coarse)").matches
        ? "add"
        : "only";
    const next = changeSelection(previous, item, mode, sameType, limit);
    if (next === previous && mode === "add") toast.error(t("limit"));
    select(next);
  };
  const selectAll = () =>
    select(
      files.length
        ? files.slice(0, limit)
        : picker
          ? []
          : folders.slice(0, limit),
    );
  const keyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      !root.current?.contains(target) ||
      target.closest("input,textarea,select,button,[contenteditable=true]") ||
      busy
    )
      return;
    const key = event.key;
    const modified = event.metaKey || event.ctrlKey;
    const keyItem =
      target.closest<HTMLElement>("[data-media-item]")?.dataset.mediaItem;
    const index = visible.findIndex(v => itemKey(v) === keyItem);
    const item = visible[index] ?? selected[0];
    const targetItems =
      item && !selectedKeys.has(itemKey(item)) ? [item] : selected;
    const shortcuts = menuFor(targetItems);
    const lower = key.toLowerCase();
    if (modified && lower === "a") selectAll();
    else if (modified && key === "[") step(-1);
    else if (modified && key === "]") step(1);
    else if (modified && lower === "z" && undo) void commit(undo);
    else if (modified && lower === "v" && clipboard) paste();
    else if (
      modified &&
      lower === "n" &&
      event.shiftKey &&
      policy?.folders &&
      !trash &&
      !picker
    )
      ask({ kind: "createFolder", items: [] });
    else if (key === "Backspace" || (modified && key === "ArrowUp")) goUp();
    else if (key === "Escape") select([]);
    else if (key === "Enter" && item) open(item);
    else if (key === " " && item) {
      if (isFolder(item)) open(item);
      else if (item.url && !trash) preview({ file: item });
    } else if (
      key === "Delete" ||
      key === "F2" ||
      (modified && ["c", "x"].includes(lower))
    ) {
      const name =
        key === "Delete"
          ? trash
            ? "purge"
            : "moveTrash"
          : key === "F2"
            ? "rename"
            : lower === "c"
              ? "copy"
              : "cut";
      shortcuts.find(x => x.name === name)?.run();
    } else if (
      index >= 0 &&
      [
        "ArrowRight",
        "ArrowLeft",
        "ArrowDown",
        "ArrowUp",
        "Home",
        "End",
      ].includes(key)
    ) {
      const nodes = Array.from(
        root.current.querySelectorAll<HTMLElement>("[data-media-item]"),
      );
      const columns =
        layout === "grid"
          ? Math.max(
              1,
              nodes.filter(node => node.offsetTop === nodes[0].offsetTop)
                .length,
            )
          : 1;
      const moveBy =
        key === "ArrowRight"
          ? 1
          : key === "ArrowLeft"
            ? -1
            : key === "ArrowDown"
              ? columns
              : -columns;
      const next =
        key === "Home"
          ? 0
          : key === "End"
            ? nodes.length - 1
            : Math.max(0, Math.min(nodes.length - 1, index + moveBy));
      const row = visible[next];
      focus(itemKey(row));
      nodes[next]?.focus();
      if (!picker || !isFolder(row))
        select(
          changeSelection(
            selected,
            row,
            event.shiftKey ? "range" : "only",
            visible.filter(v => isFolder(v) === isFolder(row)),
            limit,
          ),
        );
    } else return;
    event.preventDefault();
  };

  const dragBox = React.useRef<HTMLDivElement>(null);
  const startBox = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = dragBox.current;
    if (
      !box ||
      busy ||
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      event.target !== event.currentTarget
    )
      return;
    const node = event.currentTarget;
    const rows = Array.from(
      node.querySelectorAll<HTMLElement>("[data-media-item]"),
    ).map(child => child.getBoundingClientRect());
    const { clientX: x, clientY: y } = event;
    const start = node.getBoundingClientRect();
    node.setPointerCapture(event.pointerId);
    if (!event.ctrlKey && !event.metaKey) select([]);
    const update = (e: PointerEvent) => {
      const left = Math.min(x, e.clientX),
        top = Math.min(y, e.clientY),
        right = Math.max(x, e.clientX),
        bottom = Math.max(y, e.clientY);
      Object.assign(box.style, {
        display: "block",
        left: `${left - start.left}px`,
        top: `${top - start.top}px`,
        width: `${right - left}px`,
        height: `${bottom - top}px`,
      });
      const hits = visible.filter((item, index) => {
        const bounds = rows[index];
        return (
          (!picker || !isFolder(item)) &&
          bounds &&
          bounds.bottom >= top &&
          bounds.top <= bottom &&
          bounds.right >= left &&
          bounds.left <= right
        );
      });
      const includeFiles = hits.some(item => !isFolder(item));
      select(
        hits.filter(item => isFolder(item) !== includeFiles).slice(0, limit),
      );
    };
    const end = () => {
      box.style.display = "none";
      node.removeEventListener("pointermove", update);
    };
    node.addEventListener("pointermove", update);
    node.addEventListener("lostpointercapture", end, { once: true });
  };

  if (!data || !policy) {
    if (query.isError) {
      const denied = queryError(query.error) === "denied";
      return (
        <Empty role="alert">
          <FolderSimpleIcon
            aria-hidden
            className="text-muted-foreground size-12"
            weight="duotone"
          />
          <EmptyTitle>{t(denied ? "denied" : "error")}</EmptyTitle>
          {!denied && (
            <Button
              type="button"
              onClick={() => void query.refetch()}
              isLoading={query.isFetching}
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("retry")}
            </Button>
          )}
        </Empty>
      );
    }
    return (
      <div className="flex flex-col gap-3 p-3">
        <Skeleton className="h-10" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  const sidebar = (
    <Sidebar
      data={data}
      where={where}
      picker={!!picker}
      browse={browse}
      dropProps={dropProps}
      stats={
        admin && policy.usage
          ? () => {
              openDrawer(false);
              showStats(true);
            }
          : undefined
      }
    />
  );
  const actions = menuFor(selected);
  const pageCount = Math.max(1, Math.ceil(data.total / 60));
  const upLink = (id: number | null, label: string) => (
    <button
      type="button"
      key={id ?? 0}
      onClick={() => browse({ view: "folder", folderId: id ?? undefined })}
      className="hover:text-foreground data-[drag=true]:bg-primary/10 max-w-48 shrink-0 truncate rounded-md px-1.5 py-1 hover:underline"
      {...dropProps(id)}
    >
      {label}
    </button>
  );
  return (
    <div
      ref={root}
      data-media-finder=""
      onKeyDown={keyDown}
      className="bg-card text-card-foreground @container/media min-w-0 overflow-hidden rounded-2xl border text-sm shadow-xs"
    >
      <div
        className={cn(
          "flex min-w-0",
          picker
            ? "h-[min(70dvh,38rem)] min-h-80"
            : "h-[min(74dvh,48rem)] min-h-108",
        )}
      >
        <div className="hidden w-49 shrink-0 grid-rows-[minmax(0,1fr)] border-e @3xl/media:grid">
          {sidebar}
        </div>
        <section
          className="flex min-w-0 flex-1 flex-col"
          aria-label={t("library")}
          aria-busy={query.isFetching || mutation.isPending}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-b p-2.5 @xl/media:px-4">
            <Button
              type="button"
              size="icon-sm"
              className="@3xl/media:hidden"
              aria-label={t("browse")}
              variant="outline"
              onClick={() => openDrawer(true)}
            >
              <ListIcon aria-hidden />
            </Button>
            <div className="relative min-w-32 flex-1">
              <MagnifyingGlassIcon
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 z-1 size-4 -translate-y-1/2"
                weight="duotone"
              />
              <Input
                className="h-9 ps-9 text-base @lg/media:text-sm"
                type="search"
                maxLength={255}
                value={text}
                placeholder={t("search")}
                aria-label={t("search")}
                onChange={event => setText(event.currentTarget.value)}
              />
            </div>
            {policy.ai && text.trim() && !text.includes("|") && (
              <Button
                title={t("expand")}
                aria-label={t("expand")}
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={expand.isPending}
                onClick={() => expand.mutate(text)}
              >
                <SparkleIcon aria-hidden weight="duotone" />
              </Button>
            )}
            {policy.folders && !trash && !picker && (
              <Button
                title={t("newFolder")}
                aria-label={t("newFolder")}
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => ask({ kind: "createFolder", items: [] })}
              >
                <FolderPlusIcon aria-hidden weight="duotone" />
                <span className="hidden @2xl/media:inline">
                  {t("newFolder")}
                </span>
              </Button>
            )}
            {availability && (
              <MediaUploadControls
                admin={admin}
                folderId={parentId}
                onUploaded={reload}
                allowFolders={policy.uploadFolders}
                disabled={busy}
                policy={policy}
              />
            )}
            {records && (
              <Button
                aria-label={t("table")}
                title={t("table")}
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={records}
              >
                <RowsIcon aria-hidden weight="duotone" />
              </Button>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1 border-b px-2 py-2 @xl/media:px-3">
            <div className="flex gap-0.5">
              <Button
                type="button"
                aria-label={t("back")}
                title={t("back")}
                disabled={!history.index}
                variant="ghost"
                size="icon-sm"
                onClick={() => step(-1)}
              >
                <CaretLeftIcon aria-hidden />
              </Button>
              <Button
                type="button"
                aria-label={t("forward")}
                title={t("forward")}
                disabled={history.index >= history.pages.length - 1}
                variant="ghost"
                size="icon-sm"
                onClick={() => step(1)}
              >
                <CaretRightIcon aria-hidden />
              </Button>
              {parentId !== null && (
                <Button
                  type="button"
                  aria-label={t("up")}
                  title={t("up")}
                  variant="ghost"
                  size="icon-sm"
                  onClick={goUp}
                >
                  <ArrowUpIcon aria-hidden />
                </Button>
              )}
            </div>
            <nav
              aria-label={t("folders")}
              className="text-muted-foreground flex min-w-16 flex-1 items-center overflow-x-auto whitespace-nowrap"
            >
              {where.view === "folder" ? (
                <>
                  {upLink(null, t("folders"))}
                  {trail.map(folder => (
                    <React.Fragment key={folder.id}>
                      <CaretRightIcon className="size-3 shrink-0" aria-hidden />
                      {upLink(folder.id, folder.name)}
                    </React.Fragment>
                  ))}
                </>
              ) : (
                <span className="text-foreground truncate px-1.5 font-semibold">
                  {t(activeTitle)}
                </span>
              )}
            </nav>
            {undo && (
              <Button
                disabled={busy}
                title={t("undo")}
                aria-label={t("undo")}
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => void commit(undo)}
              >
                <ArrowUUpLeftIcon aria-hidden />
              </Button>
            )}
            {clipboard && !trash && (
              <Button
                disabled={busy}
                title={t("paste")}
                aria-label={t("paste")}
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={paste}
              >
                <ClipboardTextIcon aria-hidden weight="duotone" />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("sort")}
                    title={t("sort")}
                  />
                }
              >
                {sort.order === "asc" ? (
                  <SortAscendingIcon aria-hidden />
                ) : (
                  <SortDescendingIcon aria-hidden />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                {orderOptions.map(key => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => {
                      setSort(prev => ({ ...prev, sort: key }));
                      changePage(1);
                    }}
                  >
                    {sort.sort === key && <CheckIcon aria-hidden />}
                    {t(key)}
                  </DropdownMenuItem>
                ))}
                {(["asc", "desc"] as const).map(key => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => {
                      setSort(prev => ({ ...prev, order: key }));
                      changePage(1);
                    }}
                  >
                    {sort.order === key && <CheckIcon aria-hidden />}
                    {t(key)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <ButtonGroup aria-label={t("library")}>
              {gridOptions.map(([value, Glyph]) => (
                <Button
                  key={value}
                  type="button"
                  size="icon-sm"
                  aria-label={t(value)}
                  title={t(value)}
                  aria-pressed={layout === value}
                  variant={layout === value ? "secondary" : "outline"}
                  onClick={() => setLayout(value)}
                >
                  <Glyph aria-hidden weight="duotone" />
                </Button>
              ))}
            </ButtonGroup>
          </div>
          {query.isError && (
            <div role="alert" className="p-2 text-sm">
              {t("error")}{" "}
              <Button variant="link" onClick={() => void query.refetch()}>
                <ArrowClockwiseIcon aria-hidden />
                {t("retry")}
              </Button>
            </div>
          )}
          {trash && (
            <p className="text-muted-foreground border-b px-4 py-2 text-sm">
              {t("trashHint")}
            </p>
          )}
          <div className="flex min-h-0 min-w-0 flex-1">
            {layout === "columns" && !trash && (
              <FolderColumns
                data={data}
                where={where}
                browse={browse}
                dropProps={dropProps}
              />
            )}
            <div
              key={JSON.stringify(request)}
              className="flex min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain p-2"
            >
              {!visible.length ? (
                <Empty>
                  <FolderOpenIcon
                    className="text-muted-foreground size-14"
                    aria-hidden
                    weight="duotone"
                  />
                  <EmptyTitle>
                    {t(search || picker ? "noMatches" : "empty")}
                  </EmptyTitle>
                  <p className="text-muted-foreground">{t("emptyHint")}</p>
                </Empty>
              ) : (
                <div
                  role="listbox"
                  aria-label={t("library")}
                  aria-multiselectable={limit > 1}
                  className={cn(
                    "relative grid min-w-0 flex-1 content-start overflow-clip select-none",
                    layout === "grid"
                      ? "gap-2 @lg/media:gap-3"
                      : "grid-cols-1 gap-0.5",
                  )}
                  style={
                    layout === "grid"
                      ? {
                          gridTemplateColumns: `repeat(auto-fill, minmax(min(45%, clamp(92px, 27cqw, ${zoom}px)), 1fr))`,
                        }
                      : undefined
                  }
                  onPointerDown={startBox}
                  onDragEnd={() => {
                    dragged.current = [];
                  }}
                >
                  {visible.map(item => {
                    const key = itemKey(item);
                    const subset = selectedKeys.has(key) ? selected : [item];
                    return (
                      <MediaTile
                        key={key}
                        item={item}
                        layout={layout}
                        selected={selectedKeys.has(key)}
                        focusable={currentFocus === key}
                        onSelect={event => onSelect(item, event)}
                        onOpen={() => open(item)}
                        dropProps={dropProps}
                        onDrag={
                          policy.move &&
                          (!isFolder(item) || policy.folders) &&
                          !picker &&
                          !trash &&
                          !busy
                            ? event => {
                                dragged.current = subset;
                                event.dataTransfer.setData(dndType, key);
                                event.dataTransfer.effectAllowed = "move";
                                select(subset);
                              }
                            : undefined
                        }
                        actions={() => menuFor(subset)}
                      />
                    );
                  })}
                  <div
                    ref={dragBox}
                    aria-hidden
                    className="border-primary bg-primary/10 pointer-events-none absolute hidden rounded-sm border"
                  />
                </div>
              )}
            </div>
          </div>
          <footer className="bg-muted/25 flex min-h-13 flex-wrap items-center gap-2 border-t px-3 py-2">
            {selected.length > 0 ? (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("clearSelection")}
                  onClick={() => select([])}
                >
                  <XIcon aria-hidden />
                </Button>
                {t("selected")} <SlidingNumber value={selected.length} />
                {actions.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          size="icon-sm"
                          variant="outline"
                          type="button"
                          aria-label={t("actions")}
                        />
                      }
                    >
                      <DotsThreeIcon aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      className="max-h-[min(70dvh,26rem)] min-w-52 overflow-auto"
                      align="start"
                    >
                      {actions.map(
                        ({ name, icon: Glyph, run, destructive }) => (
                          <DropdownMenuItem
                            key={name}
                            onClick={run}
                            variant={destructive ? "destructive" : "default"}
                          >
                            <Glyph aria-hidden weight="duotone" />
                            {t(name)}
                          </DropdownMenuItem>
                        ),
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            ) : (
              <span className="text-muted-foreground flex items-center gap-1 text-xs">
                {t("files")} ·{" "}
                <SlidingNumber value={picker ? files.length : data.total} />
              </span>
            )}
            {!!visible.length && limit > 1 && !selected.length && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className={picker ? "hidden @lg/media:flex" : undefined}
                onClick={selectAll}
              >
                <CheckIcon aria-hidden />
                {t("selectAll")}
              </Button>
            )}
            <div className="ms-auto flex items-center gap-2">
              {layout === "grid" && (
                <input
                  className="accent-primary hidden h-6 w-24 @lg/media:block"
                  aria-label={t("zoom")}
                  title={t("zoom")}
                  type="range"
                  min={96}
                  max={208}
                  step={8}
                  value={zoom}
                  onChange={event => setZoom(Number(event.currentTarget.value))}
                />
              )}
              {pageCount > 1 && (
                <div className="flex items-center gap-1 text-xs">
                  <Button
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                    disabled={page <= 1 || busy}
                    aria-label={t("prev")}
                    onClick={() => changePage(page - 1)}
                  >
                    <CaretLeftIcon aria-hidden />
                  </Button>
                  <SlidingNumber value={page} /> /{" "}
                  <SlidingNumber value={pageCount} />
                  <Button
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                    disabled={page >= pageCount || busy}
                    aria-label={t("next")}
                    onClick={() => changePage(page + 1)}
                  >
                    <CaretRightIcon aria-hidden />
                  </Button>
                </div>
              )}
              {picker ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    !selected.length ||
                    selected.length > limit ||
                    busy ||
                    !policy.reuse
                  }
                  onClick={() => picker.onSelect(selected.filter(isFile))}
                >
                  <CheckIcon aria-hidden />
                  {t("add")}
                </Button>
              ) : (
                <span className="text-muted-foreground hidden text-xs @4xl/media:inline">
                  {t("shortcut")}
                </span>
              )}
            </div>
          </footer>
        </section>
      </div>
      {drawer && (
        <Dialog open onOpenChange={openDrawer}>
          <DialogContent className="inset-x-0 top-auto bottom-0 max-h-[85dvh] w-full translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] rounded-b-none p-3 sm:left-1/2 sm:-translate-x-1/2">
            <DialogTitle className="px-3">{t("browse")}</DialogTitle>
            {sidebar}
          </DialogContent>
        </Dialog>
      )}
      {prompt && (
        <ChangeDialog
          prompt={prompt}
          folders={data.folders}
          parentId={parentId}
          pending={busy}
          onChange={commit}
          onClose={() => ask(null)}
        />
      )}
      {details && (
        <DetailsDialog
          scope={scope}
          admin={admin}
          file={details}
          onClose={() => inspect(null)}
          onPrompt={value => {
            inspect(null);
            ask(value);
          }}
        />
      )}
      {look && (
        <React.Suspense fallback={<Skeleton className="h-32" />}>
          <QuickLook
            key={look.file.id}
            admin={admin}
            policy={policy}
            file={look.file}
            edit={look.edit}
            onClose={() => preview(null)}
            onChanged={() => {
              preview(null);
              reload();
            }}
            onPrev={
              currentLook > 0
                ? () => preview({ file: files[currentLook - 1] })
                : undefined
            }
            onNext={
              currentLook >= 0 && currentLook < files.length - 1
                ? () => preview({ file: files[currentLook + 1] })
                : undefined
            }
          />
        </React.Suspense>
      )}
      {stats && (
        <Dialog open onOpenChange={showStats}>
          <DialogContent className="sm:max-w-3xl">
            <DialogTitle className="flex items-center gap-2">
              <ChartPieSliceIcon aria-hidden weight="duotone" />
              {t("stats")}
            </DialogTitle>
            <React.Suspense fallback={<Skeleton className="h-64" />}>
              <MediaStats admin={admin} />
            </React.Suspense>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

/** Allows existing file screens to retain their detailed records and ALT tools. */
export const FilesWorkspace = ({
  admin,
  children,
}: {
  admin: boolean;
  children: React.ReactNode;
}) => {
  const t = useMediaText();
  const [details, setDetails] = React.useState(false);
  if (details)
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <Button
          className="self-start"
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setDetails(false)}
        >
          <GridFourIcon weight="duotone" aria-hidden />
          {t("library")}
        </Button>
        {children}
      </div>
    );
  return <MediaFinder admin={admin} records={() => setDetails(true)} />;
};
