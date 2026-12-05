import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import type { AnyEditablePageDefinition } from "@/content/editor";

import { useEditWidgets } from "@/blocks/edit-widgets-context";
import { EditablePage } from "@/blocks/page";
import { useEditablePage } from "@/blocks/page-context";
import { ContentZone } from "@/blocks/zone";
import { createContentEditorAdapter } from "@/content/editor";

import {
  holdsPagePermission,
  mergePageLayout,
  moderatorPermissionsQueryOptions,
  pageLayoutQueryOptions,
  savePageLayout,
} from "./query";
import { pageWidgetsRegistry } from "./registry";

/**
 * Everything a registered editable page needs to be editable, from the page
 * definition alone.
 *
 * Core owns the two routes a page layout is read and written through, so it
 * owns talking to them: a page wraps its zones in this and declares nothing
 * else - no query, no adapter, no permission check of its own.
 *
 * Staff holding the page definition's permission get an edit mode; everyone
 * else sees the saved widgets. Warm its data with `loadPageWidgets` in the
 * route's loader. The page must also be registered on the API
 * (`buildApiPlugin({ editablePages })`).
 *
 * @example
 * ```tsx
 * import { defineEditablePage } from "@vitnode/core/content/editor";
 * import { PageWidgets, PageWidgetsZone } from "@vitnode/core/tanstack/widgets";
 *
 * // Placeholder names: register the same definition on the API.
 * export const examplePage = defineEditablePage({
 *   id: "example:home",
 *   permission: { module: "widgets", permission: "can_edit" },
 *   zones: { sidebar: { max: 10 } },
 * });
 *
 * export const ExampleHome = () => (
 *   <PageWidgets page={examplePage}>
 *     <PageWidgetsZone id="sidebar" />
 *   </PageWidgets>
 * );
 * ```
 */
export const PageWidgets = ({
  children,
  openEditing,
  page,
}: {
  children: React.ReactNode;
  /** Arrive with edit mode asked for - what a `?edit=true` link hands you. */
  openEditing?: boolean;
  page: AnyEditablePageDefinition;
}) => {
  const queryClient = useQueryClient();
  const { data: layout } = useQuery(pageLayoutQueryOptions(page.id));
  const { data: held } = useQuery(moderatorPermissionsQueryOptions());

  const adapter = useMemo(
    () =>
      createContentEditorAdapter({
        page,
        save: async payload => {
          const stored = await savePageLayout(payload);

          queryClient.setQueryData(
            pageLayoutQueryOptions(page.id).queryKey,
            current => mergePageLayout(current, stored),
          );

          return stored;
        },
      }),
    [page, queryClient],
  );

  const permission = page.permission;
  const canEdit =
    // Never offered while the stored layout is unknown: the editor would open
    // on empty zones, and a Save from there is a Save that meant to write over
    // whatever is actually stored.
    layout != null &&
    permission.plugin !== undefined &&
    holdsPagePermission(held, {
      module: permission.module,
      permission: permission.permission,
      plugin: permission.plugin,
    });

  return (
    <EditablePage
      adapter={adapter}
      canEdit={canEdit}
      layout={layout ?? null}
      openEditing={openEditing}
      page={page}
    >
      {children}
    </EditablePage>
  );
};

/** One widget area of the page {@link PageWidgets} is rendering. */
export const PageWidgetsZone = ({
  className = "flex flex-col gap-6",
  id,
}: {
  className?: string;
  /** One of the zone ids the page definition declares. */
  id: string;
}) => (
  <ContentZone className={className} id={id} registry={pageWidgetsRegistry()} />
);

/**
 * Whether a zone of the page {@link PageWidgets} renders needs room: it has
 * saved widgets, or the editor is open on this page, where an empty zone is
 * somewhere to drop one. Use it to give a zone its own column - a sidebar -
 * only when that column has something in it. Call it inside `PageWidgets`;
 * outside one it is always `false`.
 *
 * @example
 * ```tsx
 * const ForumLayout = ({ children }: { children: React.ReactNode }) => {
 *   const sidebar = usePageWidgetsZoneActive("sidebar");
 *
 *   return (
 *     <div className={sidebar ? "grid lg:grid-cols-[1fr_20rem]" : undefined}>
 *       {children}
 *       {sidebar ? <PageWidgetsZone id="sidebar" /> : null}
 *     </div>
 *   );
 * };
 * ```
 */
export const usePageWidgetsZoneActive = (id: string): boolean => {
  const page = useEditablePage();
  const control = useEditWidgets();
  if (!page) return false;
  if (control?.editing === true && control.offer?.pageId === page.pageId) {
    return true;
  }

  return (page.lookupZone(id)?.blocks.length ?? 0) > 0;
};
