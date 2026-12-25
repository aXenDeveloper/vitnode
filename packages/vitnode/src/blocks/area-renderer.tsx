import type { ReactElement } from "react";

import {
  areaLayoutClassNames,
  areaLayoutStyle,
  areaMarginStyle,
  contentNodeKey,
} from "@vitnode/api/blocks/area";
import { createElement, Fragment } from "react";

import type { BlockAreaInstance, BlockAreaStoredLayout } from "./types";

export type ContentAreaChildRenderer = (
  child: unknown,
  index: number,
) => null | ReactElement;

export interface ContentAreaProps {
  area: BlockAreaInstance;
  renderChild: ContentAreaChildRenderer;
}

// A wide screen can still contain a narrow sidebar. Share these container
// thresholds across the public renderer, editing canvas and drop previews.
const tracks = {
  1: "grid-cols-1",
  2: "grid-cols-1 @xl/vn-area:grid-cols-2",
  3: "grid-cols-1 @xl/vn-area:grid-cols-2 @3xl/vn-area:grid-cols-3",
  4: "grid-cols-1 @xl/vn-area:grid-cols-2 @5xl/vn-area:grid-cols-4",
} as const;

/** Grid classes for a widget area inside its named container. */
export const areaGridClasses = (layout: BlockAreaStoredLayout): string => {
  if (layout.columns === 2) {
    if (layout.split === 4)
      return areaLayoutClassNames(
        layout,
        "grid-cols-1 @xl/vn-area:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
      );
    if (layout.split === 8)
      return areaLayoutClassNames(
        layout,
        "grid-cols-1 @xl/vn-area:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
      );
  }
  return areaLayoutClassNames(layout, tracks[layout.columns]);
};

const visibility = {
  all: "",
  desktop:
    "max-lg:hidden group-data-[editor-preview=desktop]/editor-preview:block! group-data-[editor-preview=tablet]/editor-preview:hidden! group-data-[editor-preview=phone]/editor-preview:hidden!",
  tablet:
    "max-md:hidden lg:hidden group-data-[editor-preview=desktop]/editor-preview:hidden! group-data-[editor-preview=tablet]/editor-preview:block! group-data-[editor-preview=phone]/editor-preview:hidden!",
  phone:
    "md:hidden group-data-[editor-preview=desktop]/editor-preview:hidden! group-data-[editor-preview=tablet]/editor-preview:hidden! group-data-[editor-preview=phone]/editor-preview:block!",
};

export const ContentArea = ({
  area,
  renderChild,
}: ContentAreaProps): null | ReactElement => {
  if (area.children.length === 0) return null;

  const grid = createElement(
    "div",
    {
      className: areaGridClasses(area.layout),
      "data-area-id": area.id,
      style: areaLayoutStyle(area.layout),
    },
    area.children.map((child, index) =>
      createElement(
        Fragment,
        { key: contentNodeKey(child, index) },
        renderChild(child, index),
      ),
    ),
  );

  const title = area.layout.sectionTitle?.trim();
  const wrapper = {
    className: `@container/vn-area min-w-0 ${visibility[area.layout.visibility ?? "all"]}`,
    style: areaMarginStyle(area.layout),
  };

  if (!title) return createElement("div", wrapper, grid);

  return createElement(
    "details",
    {
      ...wrapper,
      className: `${wrapper.className} vn-area-disclosure bg-muted text-foreground dark:bg-card dark:text-card-foreground rounded-xl`,
      open: true,
    },
    createElement(
      "summary",
      {
        className:
          "focus-visible:ring-ring cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold wrap-anywhere outline-none focus-visible:ring-2",
      },
      title,
    ),
    createElement(
      "div",
      null,
      createElement("div", { className: "px-1 pb-1" }, grid),
    ),
  );
};
