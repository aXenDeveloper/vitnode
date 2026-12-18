import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableRowId } from "@/components/table/data-table-content";

import { ReorderProviderDataTable } from "@/components/table/reorder";
import { Button } from "@/components/ui/button";

import type { AdminPromotionRule } from "./role-promotions-api";

export interface PromotionSortableProps {
  itemClassName: string;
  labelOf: (rule: AdminPromotionRule) => string;
  onMove: (activeId: DataTableRowId, overId: DataTableRowId) => void;
  renderRule: (
    rule: AdminPromotionRule,
    handle: React.ReactNode,
  ) => React.ReactNode;
  rules: AdminPromotionRule[];
}

const SortableRule = ({
  className,
  label,
  render,
  rule,
}: {
  className: string;
  label: string;
  render: PromotionSortableProps["renderRule"];
  rule: AdminPromotionRule;
}) => {
  const t = useTranslations("core.global.data_table");
  const shouldReduceMotion = useReducedMotion();
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: rule.id,
    transition: shouldReduceMotion
      ? null
      : { duration: 200, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
  });

  return (
    <li
      className={cn(className, isDragging && "relative z-10 shadow-lg")}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {render(
        rule,
        <Button
          aria-label={t("reorder_row", { name: label })}
          className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing"
          ref={setActivatorNodeRef}
          size="icon-sm"
          variant="ghost"
          {...attributes}
          {...listeners}
        >
          <DotsSixVerticalIcon aria-hidden="true" weight="duotone" />
        </Button>,
      )}
    </li>
  );
};

/** The rules with drag handles. Loaded on its own, since it brings dnd-kit. */
const PromotionSortable = ({
  itemClassName,
  labelOf,
  onMove,
  renderRule,
  rules,
}: PromotionSortableProps) => (
  <ReorderProviderDataTable
    ids={rules.map(({ id }) => id)}
    labelOf={id => {
      const rule = rules.find(item => item.id === id);

      return rule ? labelOf(rule) : undefined;
    }}
    onMove={onMove}
  >
    {rules.map(rule => (
      <SortableRule
        className={itemClassName}
        key={rule.id}
        label={labelOf(rule)}
        render={renderRule}
        rule={rule}
      />
    ))}
  </ReorderProviderDataTable>
);

export default PromotionSortable;
