import type { PointerSensorOptions } from "@dnd-kit/core";
import type { PointerEvent } from "react";

import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

export class FinePointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: (
        { nativeEvent: event }: PointerEvent,
        { onActivation }: PointerSensorOptions,
      ): boolean => {
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          event.pointerType === "touch"
        ) {
          return false;
        }

        onActivation?.({ event });

        return true;
      },
    },
  ];
}

/**
 * Mouse, touch and keyboard, for a sortable list. Give the drag handle
 * `touch-none`, or a finger scrolls the page instead of dragging.
 */
export const useSortableSensors = () =>
  useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
