import type { RichTextDocument } from "@vitnode/core/content/rich-text";

import {
  DeviceMobileIcon,
  DeviceTabletIcon,
  EyeIcon,
  MonitorIcon,
  RectangleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@vitnode/core/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useContentFormReferences } from "@vitnode/core/content/admin-form";
import {
  findLangValue,
  getLangValue,
} from "@vitnode/core/lib/helpers/multi-lang";
import { cn } from "cn";
import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "use-intl";

import type { BlogArticleItem } from "@/pages/post-article";

import { blogCategoriesQueryOptions } from "@/pages/blog-queries";
import { BlogArticle } from "@/pages/post-article";
import { postCategories } from "@/pages/post-categories";

import type { ArticleEditorState } from "./use-article-editor";

const EMPTY_DOCUMENT = {
  content: [],
  type: "doc",
} as unknown as RichTextDocument;

const numericIds = (value: unknown): number[] =>
  Array.isArray(value)
    ? value.filter((id): id is number => typeof id === "number")
    : [];

/** The article as readers will see it, built from the unsaved form values. */
const usePreviewArticle = (editor: ArticleEditorState) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.preview");
  const { fieldLocale: locale, source } = editor;
  const values = React.useDeferredValue(editor.values);
  const references = useContentFormReferences({
    contentTypeId: editor.contentTypeId,
    values,
  });
  const categories = useQuery(blogCategoriesQueryOptions(locale));
  const [now] = React.useState(() => new Date().toISOString());

  const people = Map.groupBy(references.people, person => person.id);
  const coverId = values.coverImage;
  const item = {
    authorId: numericIds((values as { authorId?: unknown }).authorId).flatMap(
      id => people.get(id) ?? [],
    ),
    categoryId: numericIds(values.categoryId),
    content:
      findLangValue(values.content, locale) ??
      findLangValue(values.content, source) ??
      EMPTY_DOCUMENT,
    coverImage:
      typeof coverId === "number"
        ? (references.files.find(file => file.id === coverId) ?? null)
        : null,
    coverImageAlt:
      getLangValue(values.coverImageAlt, locale) ||
      getLangValue(values.coverImageAlt, source) ||
      null,
    id: 0,
    publishedAt: now,
    title:
      getLangValue(values.title, locale) ||
      getLangValue(values.title, source) ||
      t("untitled"),
    updatedAt: now,
  } as unknown as BlogArticleItem;

  return { categories: categories.data?.items ?? [], item, locale };
};

/**
 * Renders children inside an iframe that carries the page's stylesheets and
 * theme, so the article's media queries follow the frame's width.
 */
const PreviewFrame = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => {
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const [body, setBody] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    // No `src`: the initial about:blank document is ready right away and
    // stays, so it is safe to portal into.
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;

    const sync = () => {
      doc.head.replaceChildren(
        ...[
          ...document.head.querySelectorAll('style, link[rel="stylesheet"]'),
        ].map(node => node.cloneNode(true)),
      );
      doc.documentElement.className = document.documentElement.className;
      doc.documentElement.style.cssText =
        document.documentElement.style.cssText;
      for (const attribute of ["data-theme", "lang", "dir"]) {
        const value = document.documentElement.getAttribute(attribute);
        if (value === null) doc.documentElement.removeAttribute(attribute);
        else doc.documentElement.setAttribute(attribute, value);
      }
      doc.body.className = cn(
        document.body.className,
        "bg-background text-foreground antialiased",
      );
    };
    sync();
    // The frame's document exists only after mount, so the portal target is
    // set here rather than in the initial state.
    setBody(doc.body);

    // Theme switches and style updates follow the admin page.
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true });
    observer.observe(document.documentElement, { attributes: true });

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <iframe
      className="bg-background block size-full border-0"
      ref={frameRef}
      // Same origin so the editor can render into it; no scripts run inside.
      sandbox="allow-same-origin"
      title={title}
    >
      {body ? createPortal(children, body) : null}
    </iframe>
  );
};

/** The public article, inert: its links and buttons go nowhere in a preview. */
const PreviewArticle = React.memo(
  ({ editor }: { editor: ArticleEditorState }) => {
    const { categories, item, locale } = usePreviewArticle(editor);

    return (
      <div inert>
        <BlogArticle
          categories={postCategories(item.categoryId, categories).categories}
          contentLocale={locale}
          hidden={false}
          item={item}
          locale={locale}
        />
      </div>
    );
  },
);

type Device = "desktop" | "mobile" | "tablet";
type Orientation = "landscape" | "portrait";
interface Size {
  h: number;
  w: number;
}

const DEVICES = [
  { icon: MonitorIcon, id: "desktop" },
  { icon: DeviceTabletIcon, id: "tablet" },
  { icon: DeviceMobileIcon, id: "mobile" },
] as const;

/** Real CSS viewports in portrait, so the article's breakpoints match. */
const DEVICE_SIZE: Record<Exclude<Device, "desktop">, Size> = {
  mobile: { h: 844, w: 390 },
  tablet: { h: 1180, w: 820 },
};

const MIN: Size = { h: 320, w: 320 };
const MAX: Size = { h: 2400, w: 2560 };
/** Below this stage width there is no room to resize, so the handles hide. */
const RESIZABLE_FROM = 640;
/** Room around the frame, wide enough for the resize handles where they show. */
const stagePadding = (stage: Size) => (stage.w < RESIZABLE_FROM ? 16 : 48);

const clampSize = (size: Size): Size => ({
  h: Math.round(Math.min(MAX.h, Math.max(MIN.h, size.h))),
  w: Math.round(Math.min(MAX.w, Math.max(MIN.w, size.w))),
});

const oriented = (size: Size, orientation: Orientation): Size =>
  (orientation === "landscape") === size.w > size.h
    ? size
    : { h: size.w, w: size.h };

const useElementSize = (ref: React.RefObject<HTMLElement | null>) => {
  const [size, setSize] = React.useState<Size>({ h: 0, w: 0 });
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize({ h: entry.contentRect.height, w: entry.contentRect.width });
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return size;
};

type Edge = "both" | "x" | "y";

const RESIZE_HANDLES = {
  both: {
    axis: "w",
    grip: "size-2.5",
    label: "resize.both",
    placement: "-right-6 -bottom-6 size-6 cursor-nwse-resize",
  },
  x: {
    axis: "w",
    grip: "h-10 w-1.5",
    label: "resize.width",
    placement: "top-1/2 -right-6 h-16 w-6 -translate-y-1/2 cursor-ew-resize",
  },
  y: {
    axis: "h",
    grip: "h-1.5 w-10",
    label: "resize.height",
    placement: "-bottom-6 left-1/2 h-6 w-16 -translate-x-1/2 cursor-ns-resize",
  },
} as const;

const resizeByKey = (edge: Edge, key: string, shift: boolean) => {
  const step = shift ? 50 : 10;
  if (edge !== "y" && key === "ArrowRight") return { dx: step, dy: 0 };
  if (edge !== "y" && key === "ArrowLeft") return { dx: -step, dy: 0 };
  if (edge !== "x" && key === "ArrowDown") return { dx: 0, dy: step };
  if (edge !== "x" && key === "ArrowUp") return { dx: 0, dy: -step };

  return null;
};

/**
 * A drag handle on the frame's edge. The frame is centred, so an edge moves
 * half as far as the size changes: the delta is doubled to keep the handle
 * under the pointer. Arrow keys resize by 10px, with Shift by 50px.
 */
const ResizeHandle = ({
  edge,
  onResize,
  onResizeEnd,
  onResizeStart,
  scale,
  size,
}: {
  edge: Edge;
  onResize: (size: Size) => void;
  onResizeEnd: () => void;
  onResizeStart: () => Size;
  scale: number;
  size: Size;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.preview");
  const { axis, grip, label, placement } = RESIZE_HANDLES[edge];
  const start = React.useRef<null | { size: Size; x: number; y: number }>(null);
  const end = () => {
    start.current = null;
    onResizeEnd();
  };

  return (
    <div
      aria-label={t(label)}
      aria-orientation={edge === "y" ? "horizontal" : "vertical"}
      aria-valuemax={Math.max(MAX[axis], size[axis])}
      aria-valuemin={Math.min(MIN[axis], size[axis])}
      aria-valuenow={size[axis]}
      aria-valuetext={
        edge === "both"
          ? t("size", { height: size.h, width: size.w })
          : undefined
      }
      className={cn(
        "group/handle focus-visible:ring-ring absolute z-10 flex touch-none items-center justify-center rounded-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-inset",
        placement,
      )}
      onKeyDown={event => {
        const delta = resizeByKey(edge, event.key, event.shiftKey);
        if (!delta) return;
        const { dx, dy } = delta;
        event.preventDefault();
        const current = onResizeStart();
        onResize(clampSize({ h: current.h + dy, w: current.w + dx }));
        onResizeEnd();
      }}
      onLostPointerCapture={() => {
        if (start.current) end();
      }}
      onPointerCancel={end}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = {
          size: onResizeStart(),
          x: event.clientX,
          y: event.clientY,
        };
      }}
      onPointerMove={event => {
        if (!start.current) return;
        const dx =
          edge === "y" ? 0 : ((event.clientX - start.current.x) * 2) / scale;
        const dy =
          edge === "x" ? 0 : ((event.clientY - start.current.y) * 2) / scale;
        onResize(
          clampSize({
            h: start.current.size.h + dy,
            w: start.current.size.w + dx,
          }),
        );
      }}
      onPointerUp={end}
      role="separator"
      tabIndex={0}
    >
      <span
        aria-hidden
        className={cn(
          "bg-foreground/25 group-hover/handle:bg-foreground/50 group-focus-visible/handle:bg-ring rounded-full transition-colors duration-150",
          grip,
        )}
      />
    </div>
  );
};

/** Desktop fills the available stage. A preset keeps its own CSS size. */
const previewLayout = (stage: Size, size: null | Size) => {
  const padding = stagePadding(stage);
  const w = stage.w - padding;
  const h = stage.h - padding;
  const view = size ?? (w > 0 && h > 0 ? { h, w } : null);
  const fitScale = view ? Math.min(1, w / view.w, h / view.h) : 1;

  return {
    fitScale: Math.max(0.1, fitScale),
    resizable: stage.w >= RESIZABLE_FROM,
    view,
  };
};

/**
 * Toolbar + framed article. Tablet and mobile render at their real viewport
 * size (so breakpoints match the device) and scale down to fit; the handles
 * set any size.
 */
const PreviewPane = ({
  editor,
  onClose,
}: {
  editor: ArticleEditorState;
  onClose: () => void;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.preview");
  const [device, setDevice] = React.useState<"custom" | Device>("desktop");
  const [preferred, setPreferred] = React.useState<Orientation>("portrait");
  // null = desktop, filling the stage.
  const [size, setSize] = React.useState<null | Size>(null);
  const [frozenScale, setFrozenScale] = React.useState<null | number>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const stage = useElementSize(stageRef);
  const { fitScale, resizable, view } = previewLayout(stage, size);
  // While dragging, the scale holds still so the handle tracks the pointer.
  const scale = frozenScale ?? fitScale;
  const orientation: Orientation = size
    ? size.w > size.h
      ? "landscape"
      : "portrait"
    : preferred;

  const pickDevice = (next: Device) => {
    setDevice(next);
    setSize(next === "desktop" ? null : oriented(DEVICE_SIZE[next], preferred));
  };

  const pickOrientation = (next: Orientation) => {
    setPreferred(next);
    if (size) setSize(oriented(size, next));
  };

  const startResize = () => {
    const current = clampSize(view ?? MIN);
    if (!size) setSize(current);
    setFrozenScale(scale);

    return current;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <EyeIcon
          aria-hidden
          className="text-muted-foreground size-4"
          weight="duotone"
        />
        <SheetTitle className="text-sm font-medium">{t("title")}</SheetTitle>
        <SheetDescription className="text-muted-foreground text-xs">
          {t("unsaved", { language: editor.languageName(editor.fieldLocale) })}
        </SheetDescription>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {size ? (
            <span
              aria-live="polite"
              className="text-muted-foreground text-xs tabular-nums max-sm:hidden"
            >
              {t("size", { height: size.h, width: size.w })}
              {scale < 1
                ? ` · ${t("zoom", { percent: Math.round(scale * 100) })}`
                : null}
            </span>
          ) : null}
          {size ? (
            <Tabs
              onValueChange={value => {
                pickOrientation(value as Orientation);
              }}
              value={orientation}
            >
              <TabsList aria-label={t("orientation.label")}>
                <TabsTrigger
                  aria-label={t("orientation.portrait")}
                  value="portrait"
                >
                  <RectangleIcon
                    aria-hidden
                    className="rotate-90"
                    weight="duotone"
                  />
                  <span className="max-lg:sr-only">
                    {t("orientation.portrait")}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  aria-label={t("orientation.landscape")}
                  value="landscape"
                >
                  <RectangleIcon aria-hidden weight="duotone" />
                  <span className="max-lg:sr-only">
                    {t("orientation.landscape")}
                  </span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
          <Tabs
            onValueChange={value => {
              pickDevice(value as Device);
            }}
            value={device}
          >
            <TabsList aria-label={t("device.label")}>
              {DEVICES.map(({ icon: Icon, id }) => (
                <TabsTrigger aria-label={t(`device.${id}`)} key={id} value={id}>
                  <Icon aria-hidden weight="duotone" />
                  <span className="max-md:sr-only">{t(`device.${id}`)}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <TooltipWithContent text={t("close")}>
            <Button
              aria-label={t("close")}
              className="size-9 px-0"
              onClick={onClose}
              size="sm"
              type="button"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </TooltipWithContent>
        </div>
      </div>
      <div
        className="bg-muted/40 grid min-h-0 flex-1 place-items-center overflow-hidden"
        ref={stageRef}
      >
        {view ? (
          // One tree for every device, so a drag never re-mounts the handles.
          // The outer box takes the scaled size in layout; the inner one keeps
          // the real viewport and is scaled with a transform.
          <div
            className="relative"
            style={{ height: view.h * scale, width: view.w * scale }}
          >
            <div
              className={cn(
                "bg-background ring-foreground/10 origin-top-left overflow-hidden rounded-2xl shadow-lg ring-1",
                // Mid-drag the iframe would swallow pointer events.
                frozenScale !== null && "pointer-events-none",
              )}
              style={{
                height: view.h,
                transform: `scale(${scale})`,
                width: view.w,
              }}
            >
              <PreviewFrame title={t("frame")}>
                <PreviewArticle editor={editor} />
              </PreviewFrame>
            </div>
            {resizable
              ? (["x", "y", "both"] as const).map(edge => (
                  <ResizeHandle
                    edge={edge}
                    key={edge}
                    onResize={next => {
                      setDevice("custom");
                      setSize(next);
                    }}
                    onResizeEnd={() => {
                      setFrozenScale(null);
                    }}
                    onResizeStart={startResize}
                    scale={scale}
                    size={view}
                  />
                ))
              : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * The Preview button and its sheet: the public article built from the unsaved
 * form, at desktop, tablet or mobile size, rotatable and resizable.
 */
export const ArticlePreview = ({
  compact = false,
  editor,
}: {
  /** Below `sm`, shows only the icon. */
  compact?: boolean;
  editor: ArticleEditorState;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.preview");
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <TooltipWithContent text={t("tooltip")}>
        <Button
          onClick={() => {
            setOpen(true);
          }}
          type="button"
          variant="outline"
        >
          <EyeIcon aria-hidden weight="duotone" />
          <span className={compact ? "max-sm:sr-only" : undefined}>
            {t("open")}
          </span>
        </Button>
      </TooltipWithContent>
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent
          className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[min(72rem,calc(100vw-1.5rem))]"
          showCloseButton={false}
        >
          <PreviewPane
            editor={editor}
            onClose={() => {
              setOpen(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
};
