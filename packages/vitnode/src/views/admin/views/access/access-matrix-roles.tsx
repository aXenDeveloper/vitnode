import { CaretRightIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { CONTENT_ACCESS_ACTIONS } from "@vitnode/api/content/access/const";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";

import type { AccessMatrixModel } from "./use-access-matrix";

import { AllRolesCell, GroupCell } from "./access-matrix-cells";
import { MATRIX_GROUP_CELL, MATRIX_ROW } from "./matrix-layout";

/** The roles, folded into one row until expanded. */
export const AccessMatrixRoles = ({
  matrix,
}: {
  matrix: AccessMatrixModel;
}) => {
  const tMatrix = useTranslations("core.access.admin.matrix");
  const [expanded, setExpanded] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const panelId = React.useId();
  const { nameOf, roles } = matrix;

  const visibleRoles = roles.filter(role =>
    nameOf(role).toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <Collapsible onOpenChange={setExpanded} open={expanded} role="none">
      <div role="rowgroup">
        <div
          className={cn(
            MATRIX_ROW,
            "transition-colors duration-200",
            expanded && "bg-muted/30",
          )}
          role="row"
        >
          <div
            className="col-span-3 min-w-0 px-2 py-1.5 sm:col-span-2 sm:px-4"
            role="rowheader"
          >
            <CollapsibleTrigger
              aria-controls={panelId}
              className="hover:bg-muted/60 focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors duration-150 outline-none focus-visible:ring-3"
            >
              <CaretRightIcon
                aria-hidden="true"
                className={cn(
                  "text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-250 motion-reduce:transition-none",
                  expanded && "rotate-90",
                )}
              />
              <span className="flex flex-col">
                <span className="font-medium">{tMatrix("roles.label")}</span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {tMatrix("roles.count", { count: roles.length })}
                </span>
              </span>
            </CollapsibleTrigger>
          </div>
          {CONTENT_ACCESS_ACTIONS.map(action => (
            <AllRolesCell action={action} key={action} matrix={matrix} />
          ))}
        </div>
      </div>

      <CollapsibleContent
        className="group/roles ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none"
        id={panelId}
        keepMounted
        role="rowgroup"
      >
        <div className="ease-fluid transition-transform duration-250 group-data-ending-style/roles:-translate-y-2 group-data-ending-style/roles:duration-180 group-data-starting-style/roles:-translate-y-2 motion-reduce:transition-none">
          <div className="border-b px-4 py-2 sm:px-6" role="row">
            <label className="relative flex items-center" role="cell">
              <span className="sr-only">{tMatrix("roles.search")}</span>
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="text-muted-foreground pointer-events-none absolute start-3 size-4"
                weight="duotone"
              />
              <Input
                autoComplete="off"
                className="ps-9"
                onChange={event => {
                  setQuery(event.target.value);
                }}
                placeholder={tMatrix("roles.search")}
                spellCheck={false}
                type="search"
                value={query}
              />
            </label>
          </div>
          {visibleRoles.length === 0 ? (
            <div
              className="text-muted-foreground border-b px-6 py-4 text-sm"
              role="row"
            >
              <span role="cell">{tMatrix("roles.no_match", { query })}</span>
            </div>
          ) : (
            visibleRoles.map(role => (
              <div
                className={cn(
                  MATRIX_ROW,
                  "hover:bg-muted/40 transition-colors duration-150",
                )}
                key={role.id}
                role="row"
              >
                <div
                  className={cn(MATRIX_GROUP_CELL, "ps-6 sm:ps-12")}
                  role="rowheader"
                >
                  <RoleFormat
                    className={cn(
                      "max-w-full max-sm:*:whitespace-normal",
                      !role.color && "text-foreground",
                    )}
                    role={role}
                    title={nameOf(role)}
                  />
                </div>
                {CONTENT_ACCESS_ACTIONS.map(action => (
                  <GroupCell
                    action={action}
                    group={nameOf(role)}
                    key={action}
                    matrix={matrix}
                    row={role.id}
                  />
                ))}
              </div>
            ))
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
