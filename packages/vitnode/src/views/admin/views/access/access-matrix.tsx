import { CONTENT_ACCESS_ACTIONS } from "@vitnode/api/content/access/const";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { TooltipProvider } from "@/components/ui/tooltip";

import type { ContentAccessMatrixProps } from "./use-access-matrix";

import { GroupCell, InheritCell } from "./access-matrix-cells";
import { AccessMatrixRoles } from "./access-matrix-roles";
import {
  ContentAccessMatrixHeader,
  MATRIX_GROUP_CELL,
  MATRIX_ROW,
} from "./matrix-layout";
import { useAccessMatrix } from "./use-access-matrix";

export type { ContentAccessRuleValue } from "./use-access-matrix";

/**
 * Who may view, read, create, comment and download in one scope, as a matrix
 * of groups by action. Roles fold into one row until expanded. A ticked group
 * that a parent or a prerequisite still keeps out gets a lock explaining why,
 * from the server's preview of the unsaved rules.
 */
export const ContentAccessMatrix = (props: ContentAccessMatrixProps) => {
  const tMatrix = useTranslations("core.access.admin.matrix");
  const matrix = useAccessMatrix(props);

  const baseRows = [
    {
      desc: tMatrix("guests.desc"),
      label: tMatrix("guests.label"),
      row: "guests",
    },
    {
      desc: tMatrix("members.desc"),
      label: tMatrix("members.label"),
      row: "members",
    },
  ] as const;

  return (
    <TooltipProvider>
      {/* The rows are CSS grids that change columns by breakpoint, and the roles
          fold away as one block, which a `table` makes hard. */}
      {/* react-doctor-disable-next-line react-doctor/prefer-tag-over-role */}
      <div aria-label={tMatrix("caption")} className="text-sm" role="table">
        <ContentAccessMatrixHeader />

        <div role="rowgroup">
          <div className={MATRIX_ROW} role="row">
            <div className={cn(MATRIX_GROUP_CELL, "py-3")} role="rowheader">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{tMatrix("inherit.label")}</span>
                <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
                  {tMatrix("inherit.desc")}
                </span>
              </span>
            </div>
            {CONTENT_ACCESS_ACTIONS.map(action => (
              <InheritCell action={action} key={action} matrix={matrix} />
            ))}
          </div>

          {baseRows.map(({ desc, label, row }) => (
            <div className={MATRIX_ROW} key={row} role="row">
              <div className={MATRIX_GROUP_CELL} role="rowheader">
                <span className="flex flex-col">
                  <span className="font-medium">{label}</span>
                  <span className="text-muted-foreground text-xs">{desc}</span>
                </span>
              </div>
              {CONTENT_ACCESS_ACTIONS.map(action => (
                <GroupCell
                  action={action}
                  group={label}
                  key={action}
                  matrix={matrix}
                  row={row}
                />
              ))}
            </div>
          ))}
        </div>

        <AccessMatrixRoles matrix={matrix} />
      </div>
    </TooltipProvider>
  );
};
