import { BookmarkSimpleIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { ContentBookmarkItemState } from "./query";

import { LOGIN_PATH, returnToFor } from "../auth/redirects";
import { useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import {
  contentBookmarkItemKey,
  ContentBookmarkRequestError,
  contentBookmarksListRoot,
  contentBookmarkStateQueryOptions,
  writeContentBookmark,
} from "./query";

/** The message namespaces the Save control renders with. */
export const CONTENT_BOOKMARK_NAMESPACES = [
  "core.global",
  "core.bookmarks",
] as const;

/** Where the viewer's saved records are listed. */
export const BOOKMARKS_HREF = "/bookmarks";

/** The record a Save control bookmarks. */
export interface ContentBookmarkTarget {
  /** The content type id, such as `forum.topic`. It needs `bookmarks: true`. */
  contentTypeId: string;
  /** The record's canonical id - never a slug. */
  itemId: number | string;
}

/**
 * The signed-in viewer's bookmark of one record and the action that toggles
 * it. The toggle is optimistic: the control flips at once, the Bookmarks list
 * refreshes when the server answers, and a refusal puts the previous state
 * back with an error toast. Toggles of one record run one after another, in
 * the order pressed, so a quick double press never lands out of order.
 */
export const useContentBookmark = ({
  contentTypeId,
  itemId,
  userId,
}: ContentBookmarkTarget & { userId: number }) => {
  const t = useTranslations("core.bookmarks");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const options = contentBookmarkStateQueryOptions({
    contentTypeId,
    itemId,
    userId,
  });
  const query = useQuery(options);
  const key = contentBookmarkItemKey(userId, contentTypeId, itemId);

  const mutation = useMutation({
    mutationFn: async (saved: boolean) =>
      await writeContentBookmark({ contentTypeId, itemId, locale, saved }),
    onMutate: async saved => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ContentBookmarkItemState>(key);
      queryClient.setQueryData<ContentBookmarkItemState>(key, {
        savedAt: saved ? (previous?.savedAt ?? new Date().toISOString()) : null,
      });

      return { previous };
    },
    onError: (error, saved, context) => {
      queryClient.setQueryData(key, context?.previous ?? { savedAt: null });
      const code =
        error instanceof ContentBookmarkRequestError ? error.code : undefined;
      toast.error(t("errors.title"), {
        description: t(
          code === "unavailable"
            ? "errors.unavailable"
            : code === "limit_reached"
              ? "errors.limit_reached"
              : saved
                ? "errors.save"
                : "errors.remove",
        ),
      });
    },
    onSuccess: (state, saved) => {
      queryClient.setQueryData(key, state);
      if (saved) {
        toast.success(t("toast.saved_title"), {
          description: t("toast.saved_desc"),
        });
      } else {
        toast.success(t("toast.removed_title"), {
          description: t("toast.removed_desc"),
        });
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: contentBookmarksListRoot(userId),
      });
    },
    // One queue per record and viewer: presses apply in order.
    scope: { id: key.join("\u0000") },
  });

  const saved = (query.data?.savedAt ?? null) !== null;

  return {
    isPending: query.isPending,
    /** The toggle's own request is in flight. */
    isSaving: mutation.isPending,
    saved,
    toggle: () => {
      mutation.mutate(!saved);
    },
  };
};

// Buttons hide a duotone icon's tint; a saved bookmark shows it, solid.
const SAVED_ICON =
  "text-primary [&_svg_path[opacity]]:inline! [&_svg_path[opacity]]:opacity-100!";

const SavedIcon = ({ saved }: { saved: boolean }) => (
  <ActionSwapIcon
    className={saved ? SAVED_ICON : undefined}
    value={saved ? "saved" : "save"}
  >
    <BookmarkSimpleIcon aria-hidden="true" weight="duotone" />
  </ActionSwapIcon>
);

interface BookmarkButtonLook {
  className?: string;
  /**
   * `"label"` (default) shows the icon and Save / Saved, for a detail page
   * beside Follow; `"icon"` is a compact icon button for a card, its label
   * spoken and in the tooltip.
   */
  display?: "icon" | "label";
  /** Button height: `"sm"` (32px, default) or `"default"` (36px). */
  size?: "default" | "sm";
  variant?: "ghost" | "outline";
}

const buttonSize = (
  display: BookmarkButtonLook["display"],
  size: BookmarkButtonLook["size"],
) =>
  display === "icon"
    ? size === "default"
      ? "icon"
      : "icon-sm"
    : (size ?? "sm");

/** Reserves the button's own box while the session or state loads. */
const skeletonSize = (
  display: BookmarkButtonLook["display"],
  size: BookmarkButtonLook["size"],
) =>
  display === "icon"
    ? size === "default"
      ? "size-9"
      : "size-8"
    : size === "default"
      ? "h-9 w-22"
      : "h-8 w-20";

const GuestBookmarkButton = ({
  className,
  display = "label",
  size = "sm",
  variant = "outline",
}: BookmarkButtonLook) => {
  const t = useTranslations("core.bookmarks");
  const returnTo = useRouterState({
    select: state => returnToFor(state.location),
  });

  return (
    <TooltipWithContent text={t("sign_in_to_save")}>
      <Link
        aria-label={t("sign_in_to_save")}
        className={cn(
          buttonVariants({
            size: buttonSize(display, size),
            variant,
          }),
          "relative z-10",
          className,
        )}
        // A card's stretched link must not open the record instead.
        onClick={event => {
          event.stopPropagation();
        }}
        search={{ returnTo }}
        to={LOGIN_PATH}
      >
        <BookmarkSimpleIcon aria-hidden="true" weight="duotone" />
        {display === "icon" ? null : t("save")}
      </Link>
    </TooltipWithContent>
  );
};

const SignedInBookmarkButton = ({
  className,
  contentTypeId,
  display = "label",
  itemId,
  size = "sm",
  userId,
  variant = "outline",
}: BookmarkButtonLook & ContentBookmarkTarget & { userId: number }) => {
  const t = useTranslations("core.bookmarks");
  const { isPending, isSaving, saved, toggle } = useContentBookmark({
    contentTypeId,
    itemId,
    userId,
  });

  if (isPending) {
    return <Skeleton className={cn(skeletonSize(display, size), className)} />;
  }

  const common = {
    "aria-busy": isSaving,
    "aria-pressed": saved,
    className: cn("relative z-10", className),
    "data-saved": saved,
    onClick: (event: React.MouseEvent) => {
      // A card is one stretched link; the action is not part of it.
      event.preventDefault();
      event.stopPropagation();
      toggle();
    },
    variant,
  };
  const tooltip = saved ? t("tooltip_saved") : t("tooltip_save");

  if (display === "icon") {
    return (
      <TooltipWithContent text={tooltip}>
        <Button
          {...common}
          // One name for both states; `aria-pressed` says which it is.
          aria-label={t("save_label")}
          size={size === "default" ? "icon" : "icon-sm"}
        >
          <SavedIcon saved={saved} />
        </Button>
      </TooltipWithContent>
    );
  }

  return (
    <TooltipWithContent text={tooltip}>
      <Button {...common} size={size}>
        <SavedIcon saved={saved} />
        <ActionSwapText value={saved ? "saved" : "save"}>
          {saved ? t("saved") : t("save")}
        </ActionSwapText>
      </Button>
    </TooltipWithContent>
  );
};

/**
 * Save / Saved: puts one record in the signed-in viewer's private Bookmarks,
 * or takes it out. A pressed toggle with a tooltip; it never follows the
 * record, notifies anyone or changes a public count. A guest gets a link to
 * sign in that comes back to the page. On a card, `display="icon"` keeps it
 * compact, and a press never opens the card's link. Cards on one page share
 * one state request per content type. Universal; renders on the server as a
 * skeleton for members, since the state belongs to one viewer.
 *
 * The content type needs `bookmarks: true`.
 *
 * @example
 * ```tsx
 * import { ContentBookmarkButton } from "@vitnode/core/tanstack/bookmarks";
 *
 * <ContentBookmarkButton contentTypeId="forum.topic" itemId={topic.id} />;
 * <ContentBookmarkButton
 *   contentTypeId="blog.post"
 *   display="icon"
 *   itemId={post.id}
 *   variant="ghost"
 * />;
 * ```
 */
export const ContentBookmarkButton = ({
  className,
  contentTypeId,
  display,
  itemId,
  size,
  variant,
}: BookmarkButtonLook & ContentBookmarkTarget) => {
  const session = useSessionQuery();
  const userId = session.data?.user?.id;
  const skeleton = (
    <Skeleton className={cn(skeletonSize(display, size), className)} />
  );

  return (
    <React.Suspense fallback={skeleton}>
      <RouteMessages namespaces={CONTENT_BOOKMARK_NAMESPACES}>
        {session.isPending ? (
          skeleton
        ) : userId === undefined ? (
          <GuestBookmarkButton
            className={className}
            display={display}
            size={size}
            variant={variant}
          />
        ) : (
          <SignedInBookmarkButton
            className={className}
            contentTypeId={contentTypeId}
            display={display}
            itemId={itemId}
            size={size}
            userId={userId}
            variant={variant}
          />
        )}
      </RouteMessages>
    </React.Suspense>
  );
};
