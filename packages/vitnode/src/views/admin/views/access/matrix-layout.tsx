import type { ContentAccessAction } from "@vitnode/api/content/access/policy";

import {
  BookOpenIcon,
  ChatIcon,
  EyeIcon,
  NotePencilIcon,
  PaperclipIcon,
} from "@phosphor-icons/react/ssr";
import { CONTENT_ACCESS_ACTIONS } from "@vitnode/api/content/access/const";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { lineIcon } from "@/lib/line-icon";

// The end padding on phones leaves room for a lock beside the last column.
export const MATRIX_ROW =
  "grid grid-cols-8 items-center border-b pe-2 sm:grid-cols-7 sm:pe-0";
export const MATRIX_GROUP_CELL =
  "col-span-3 min-w-0 px-4 py-2.5 text-start sm:col-span-2 sm:px-6";
export const MATRIX_ACTION_CELL = "flex justify-center px-1 py-2.5";

const ACTION_ICONS: Record<ContentAccessAction, React.ElementType> = {
  comment: ChatIcon,
  create: NotePencilIcon,
  downloadAttachments: lineIcon(PaperclipIcon),
  read: BookOpenIcon,
  view: EyeIcon,
};

/**
 * The sticky column headings of the access matrix - names from `sm` up,
 * icons below it. Shared by the matrix and its skeleton so they line up.
 */
export const ContentAccessMatrixHeader = () => {
  const t = useTranslations("core.access.admin");
  const tMatrix = useTranslations("core.access.admin.matrix");

  return (
    <div className="bg-popover sticky top-0 z-10" role="rowgroup">
      <div
        className={cn(
          MATRIX_ROW,
          "bg-muted/40 text-muted-foreground text-xs font-medium",
        )}
        role="row"
      >
        <div className={cn(MATRIX_GROUP_CELL, "py-2")} role="columnheader">
          {tMatrix("group")}
        </div>
        {CONTENT_ACCESS_ACTIONS.map(action => {
          const Icon = ACTION_ICONS[action];

          return (
            <div
              className="flex justify-center px-1 py-2"
              key={action}
              role="columnheader"
              title={t(`actions.${action}.desc`)}
            >
              <Icon
                aria-hidden="true"
                className="size-4 sm:hidden"
                weight="duotone"
              />
              <span className="max-sm:sr-only">
                {tMatrix(`columns.${action}`)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
