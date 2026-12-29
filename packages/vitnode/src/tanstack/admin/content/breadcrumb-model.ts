import type { ContentAdminAction } from "@/content/index";
import type { ContentRouteLabels } from "@/views/admin/views/content/content-labels";

import {
  CONTENT_ADMIN_CREATE_SEGMENT,
  CONTENT_ADMIN_EDIT_SEGMENT,
} from "@/content/index";

/** `/admin/blog/articles` - the list URL the trail passes through. */
export const contentBreadcrumbListHref = (adminPath: string): string =>
  `/admin/${adminPath}`;

/**
 * The trail, as data. `none` means no trail at all, which the shell treats
 * differently from a trail whose crumbs all resolved to nothing.
 */
export type ContentBreadcrumbModel =
  | {
      action: Exclude<ContentAdminAction, "list">;
      kind: "form";
      /** The list URL, which the trail passes *through* rather than ends at. */
      listHref: string;
      segments: string[];
      /** The content type's singular, for the last crumb's own sentence. */
      singular: string;
      /** The content type's noun, for the crumb the navigation cannot label. */
      title: string;
    }
  | { kind: "list"; segments: string[]; title: string }
  | { kind: "none" };

export const CONTENT_BREADCRUMB_NONE: ContentBreadcrumbModel = { kind: "none" };

/** What the route's loader data offers a breadcrumb - all of it optional. */
export interface ContentBreadcrumbInput {
  action?: ContentAdminAction;
  adminPath?: string;
  labels?: ContentRouteLabels;
}

/**
 * The trail for one content URL, or {@link CONTENT_BREADCRUMB_NONE} when the
 * route did not resolve (an `action`, a list URL and a title are all required).
 *
 * The list crumb is labelled by the sidebar entry at `/admin/{admin.path}`;
 * `title` is carried because the screen's heading may differ from it. The form
 * crumbs need labels: the navigation does not know the `create` and `edit`
 * pages, and the parent links to the list URL.
 */
export const contentBreadcrumbModel = ({
  action,
  adminPath,
  labels,
}: ContentBreadcrumbInput = {}): ContentBreadcrumbModel => {
  if (action === undefined || adminPath === undefined || labels === undefined) {
    return CONTENT_BREADCRUMB_NONE;
  }

  const segments = adminPath.split("/");

  if (action === "list") {
    return { kind: "list", segments, title: labels.title };
  }

  return {
    action,
    kind: "form",
    listHref: contentBreadcrumbListHref(adminPath),
    segments: [
      ...segments,
      action === "create"
        ? CONTENT_ADMIN_CREATE_SEGMENT
        : CONTENT_ADMIN_EDIT_SEGMENT,
    ],
    singular: labels.singular,
    title: labels.title,
  };
};
