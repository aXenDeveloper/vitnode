import type { Active, Announcements, Over } from "@dnd-kit/core";

import { useCallback, useMemo } from "react";
import { useTranslations } from "use-intl";

import type { VisualEditorState } from "../state/types";
import type { EditorDragSource } from "./resolve-drop";
import type { PlanDrop } from "./use-drop-planner";

import { DND_REJECTION_LABELS } from "../zones/rejection-labels";
import { zoneDisplayName } from "../zones/zone-name";
import { findRegisteredBlock } from "./find-block";
import { readDragSource } from "./resolve-drop";

/** Tells screen reader users what is held and where it would land. */
export const useDndAccessibility = (
  state: VisualEditorState,
  planDrop: PlanDrop,
) => {
  const t = useTranslations("core.editor");

  const dragName = useCallback(
    (source: EditorDragSource): string => {
      if (source.kind === "catalog-area" || source.kind === "existing-area") {
        return t("area.name");
      }

      const found = findRegisteredBlock(state.zones, source.type);

      return found?.definition.name ?? found?.definition.id ?? source.type;
    },
    [state.zones, t],
  );

  const announcements = useMemo<Announcements>(() => {
    const landing = (active: Active, over: null | Over): string | undefined => {
      if (over !== null && String(over.id) === String(active.id))
        return undefined;

      const plan = planDrop(active, over);
      if (!plan) return undefined;

      const name = dragName(plan.source);
      if (plan.container === null) return t("dnd.outside", { name });

      const zone = zoneDisplayName(plan.container.zoneId);
      if (plan.rejection !== null) {
        return t(DND_REJECTION_LABELS[plan.rejection], { name, zone });
      }
      if (!plan.placement) return t("dnd.unchanged", { name, zone });

      return t(plan.container.areaId === null ? "dnd.over" : "dnd.area_over", {
        name,
        position: plan.placement.position,
        total: plan.placement.total,
        zone,
      });
    };

    const activeName = (active: Active): string => {
      const source = readDragSource(active.data.current);

      return source === null ? String(active.id) : dragName(source);
    };

    return {
      onDragCancel: ({ active }) =>
        t("dnd.cancelled", { name: activeName(active) }),
      onDragEnd: ({ active, over }) => {
        const plan = planDrop(active, over);
        if (!plan) return undefined;

        const name = dragName(plan.source);

        return plan.placement === null || plan.container === null
          ? t("dnd.not_dropped", { name })
          : t(
              plan.container.areaId === null
                ? "dnd.dropped"
                : "dnd.area_dropped",
              {
                name,
                position: plan.placement.position,
                total: plan.placement.total,
                zone: zoneDisplayName(plan.container.zoneId),
              },
            );
      },
      onDragOver: ({ active, over }) => landing(active, over),
      onDragStart: ({ active }) =>
        t("dnd.picked_up", { name: activeName(active) }),
    };
  }, [dragName, planDrop, t]);

  return useMemo(
    () => ({
      announcements,
      screenReaderInstructions: { draggable: t("dnd.instructions") },
    }),
    [announcements, t],
  );
};
