import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";

import { chartTooltipMotion } from "@/components/ui/chart-utils";

/** The gradient fill, focus ring and tooltip both overview charts share. */
export const overviewChartBase = (color: string, gradientId: string) =>
  ({
    gradients: [
      {
        id: gradientId,
        stops: [
          { color, offset: 0, opacity: 0.22 },
          { color, offset: 1, opacity: 0 },
        ],
        x1: 0,
        x2: 0,
        y1: 0,
        y2: 1,
      },
    ],
    focus: "nearest-x",
    focusRing: {
      fill: color,
      radius: 4,
      stroke: "var(--card)",
      strokeWidth: 2,
    },
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip: {
      anchor: "point",
      motion: chartTooltipMotion,
      offset: 10,
      placement: "top",
      portal,
      use: tooltip,
    },
  }) as const;
