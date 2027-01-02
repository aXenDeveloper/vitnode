import {
  DotsThreeIcon,
  PencilSimpleIcon,
  TrashIcon,
  TrophyIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserFormat } from "@/components/user-format";

import type { AnyRow, FeatureTable } from "./types";

import { StaffContext, useTableView } from "./context";
import { EditDialog, RemoveDialog } from "./controls";
import { mayChange, personOf } from "./values";

/**
 * Who added a row, or the member it is about; nothing for a guest, a starting
 * row or a deleted account.
 */
export const Author = ({
  row,
  table,
}: {
  row: AnyRow;
  table: FeatureTable;
}) => {
  const person = personOf(useTableView(table), row);

  return person ? <UserFormat avatar link user={person} /> : null;
};

/** Says that a row won, in a table another one names a `winner` of. */
export const WinnerBadge = ({ row }: { row: AnyRow }) => {
  const t = useTranslations("core.features");

  return row.isWinner ? (
    <Badge variant="warning">
      <TrophyIcon aria-hidden weight="duotone" />
      {t("winner")}
    </Badge>
  ) : null;
};

/** The edit and delete menu of a row; nothing for who may do neither. */
export const RowMenu = ({
  row,
  table,
  title,
}: {
  row: AnyRow;
  table: FeatureTable;
  title: string;
}) => {
  const t = useTranslations("core.features");
  const view = useTableView(table);
  const [open, setOpen] = React.useState<"edit" | "remove" | null>(null);
  // A choice the form doesn't ask for is changed in place, see `Editable`.
  const staff = React.use(StaffContext);
  const fields = React.useMemo(
    () =>
      Object.entries(view.columns).flatMap(([key, { by, computed, kind }]) => {
        // Worked out by the server, or as it was ordered.
        if (computed === true || kind === "cart" || by !== undefined) return [];
        const asked = view.createFields.includes(key);
        const editable =
          mayChange(view, key, staff) ??
          (asked || staff || view.update === "people");

        return editable && (asked || kind !== "choice") ? [key] : [];
      }),
    [staff, view],
  );
  const canEdit = row.can.update && fields.length > 0;
  if (!canEdit && !row.can.remove) return null;
  const close = () => setOpen(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("options", { title })}
              size="icon-sm"
              variant="ghost"
            >
              <DotsThreeIcon aria-hidden weight="bold" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {canEdit && (
            <DropdownMenuItem onClick={() => setOpen("edit")}>
              <PencilSimpleIcon aria-hidden />
              {t("edit")}
            </DropdownMenuItem>
          )}
          {row.can.remove && (
            <DropdownMenuItem
              onClick={() => setOpen("remove")}
              variant="destructive"
            >
              <TrashIcon aria-hidden />
              {t("delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {canEdit && (
        <EditDialog
          fields={fields}
          onOpenChange={close}
          open={open === "edit"}
          row={row}
          table={table}
          title={title}
        />
      )}
      {row.can.remove && (
        <RemoveDialog
          onOpenChange={close}
          open={open === "remove"}
          row={row}
          table={table}
          title={title}
        />
      )}
    </>
  );
};
