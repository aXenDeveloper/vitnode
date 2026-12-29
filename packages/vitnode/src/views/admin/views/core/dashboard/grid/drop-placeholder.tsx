import { useDndContext, useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { PlusIcon, SquaresFourIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type {
  AdminDashboardWidgetSpan,
  DashboardWidgetOption,
} from "../widgets/types";

import { widthOf } from "./geometry";
import { INCOMING_ID } from "./incoming";
import { rowsClasses, spanClasses } from "./span-classes";

export const DROP_END_ID = "vitnode-dashboard-drop-end";

const DROP_AREA_CLASS =
  "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center transition-[background-color,border-color,color] duration-150 ease-out motion-reduce:transition-none";

export const DropPlaceholder = ({ isEmpty }: { isEmpty: boolean }) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { active } = useDndContext();
  const { isOver, setNodeRef } = useDroppable({ id: DROP_END_ID });
  const dragging = active !== null;

  return (
    <div
      className={cn(
        DROP_AREA_CLASS,
        "col-span-full",
        isEmpty ? "min-h-56" : "min-h-32",
        isOver
          ? "border-primary bg-primary/15 text-primary"
          : dragging
            ? "border-primary/60 bg-primary/10 text-primary"
            : "border-input bg-card text-card-foreground",
      )}
      ref={setNodeRef}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-10 items-center justify-center rounded-md transition-colors duration-150 motion-reduce:transition-none",
          isOver
            ? "bg-primary text-primary-foreground"
            : "bg-primary/10 text-primary",
        )}
      >
        <PlusIcon aria-hidden className="size-5" />
      </span>

      <p className="text-sm leading-relaxed font-medium text-balance">
        {t("drop_here")}
      </p>

      {dragging ? null : (
        <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
          {t("drop_hint")}
        </p>
      )}
    </div>
  );
};

export const IncomingPlaceholder = ({
  widget,
}: {
  widget: DashboardWidgetOption;
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { setNodeRef } = useSortable({
    disabled: { draggable: true, droppable: false },
    id: INCOMING_ID,
  });
  const span = Math.max(
    widget.defaultSpan,
    widget.minSpan,
  ) as AdminDashboardWidgetSpan;

  return (
    <div
      aria-hidden="true"
      className={cn(
        DROP_AREA_CLASS,
        "border-primary bg-primary/10 text-primary animate-in fade-in zoom-in-98 duration-150 motion-reduce:animate-none",
        spanClasses[widthOf({ span })],
        rowsClasses[widget.defaultRows],
      )}
      ref={setNodeRef}
    >
      <span className="[&_svg]:size-5">
        {widget.icon ?? <SquaresFourIcon aria-hidden weight="duotone" />}
      </span>

      <p className="text-sm leading-relaxed font-medium text-balance">
        {t("drop_incoming", { title: widget.title })}
      </p>
    </div>
  );
};
