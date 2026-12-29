/*
 * Draws a chart into a PNG in the browser, from its numbers rather than from
 * what is on screen. Loaded on the first download only.
 */
import { line } from "d3-shape";

import type {
  ChartImageLegendItem,
  ChartImageModel,
  ChartImagePlot,
  ChartImageSeries,
} from "./model";

import { chartAxis, chartLabelIndexes } from "../chart-model";
import {
  COHORT_SCALE_CLASS,
  cohortColor,
  cohortTextColor,
} from "../cohort-scale";
import {
  CHART_IMAGE_ROW,
  CHART_IMAGE_SCALE,
  CHART_IMAGE_WIDTH,
  chartImageMax,
  chartImagePlotHeight,
} from "./model";

const PADDING = 48;
const WIDTH = CHART_IMAGE_WIDTH - PADDING * 2;
const TITLE_LINE = 38;
const SUBTITLE_LINE = 26;
const LEGEND_LINE = 28;
const AXIS_HEIGHT = 36;
const FOOTER_HEIGHT = 40;

interface Theme {
  background: string;
  border: string;
  color: (value: string) => string;
  font: string;
  foreground: string;
  muted: string;
  remove: () => void;
}

/**
 * The page's own colors and font. A canvas can't read CSS variables, so a
 * hidden element resolves each one in the theme the reader is using.
 */
const readTheme = (): Theme => {
  const probe = document.createElement("span");
  probe.className = COHORT_SCALE_CLASS;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.append(probe);
  const color = (value: string) => {
    probe.style.color = "";
    probe.style.color = value;

    return getComputedStyle(probe).color;
  };

  return {
    background: color("var(--card)"),
    border: color("var(--border)"),
    color,
    font: getComputedStyle(document.body).fontFamily,
    foreground: color("var(--foreground)"),
    muted: color("var(--muted-foreground)"),
    remove: () => {
      probe.remove();
    },
  };
};

type Context = CanvasRenderingContext2D;

interface TextOptions {
  align?: CanvasTextAlign;
  color: string;
  font: string;
}

const drawText = (
  context: Context,
  text: string,
  x: number,
  y: number,
  { align = "left", color, font }: TextOptions,
) => {
  context.font = font;
  context.fillStyle = color;
  context.textAlign = align;
  context.textBaseline = "middle";
  context.fillText(text, x, y);
};

const measure = (context: Context, text: string, font: string) => {
  context.font = font;

  return context.measureText(text).width;
};

const wrapText = (
  context: Context,
  text: string,
  font: string,
  width: number,
): string[] => {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    const joined = last === undefined ? word : `${last} ${word}`;
    if (last !== undefined && measure(context, joined, font) <= width) {
      lines[lines.length - 1] = joined;
    } else {
      lines.push(word);
    }
  }

  return lines;
};

/** Legend entries in rows that fit, so a long source name moves to the next. */
const legendRows = (
  context: Context,
  legend: ChartImageLegendItem[],
  font: string,
) => {
  const rows: { item: ChartImageLegendItem; x: number }[][] = [[]];
  let x = 0;
  for (const item of legend) {
    const width = 26 + measure(context, item.label, font) + 28;
    if (x > 0 && x + width - 28 > WIDTH) {
      rows.push([]);
      x = 0;
    }
    rows.at(-1)?.push({ item, x });
    x += width;
  }

  return legend.length > 0 ? rows : [];
};

/** A bar or swatch; the replies' one gets the page's stripes and a solid edge. */
const fillMark = (
  context: Context,
  theme: Theme,
  color: string,
  isStriped: boolean | undefined,
  box: {
    height: number;
    radii: number[];
    width: number;
    x: number;
    y: number;
  },
) => {
  const { height, radii, width, x, y } = box;
  context.fillStyle = theme.color(color);
  context.beginPath();
  context.roundRect(x, y, width, height, radii);
  context.fill();
  if (!isStriped) return;

  context.save();
  context.clip();
  context.strokeStyle = theme.background;
  context.lineWidth = 2;
  context.setLineDash([]);
  for (let at = x - height; at < x + width; at += 8) {
    context.beginPath();
    context.moveTo(at, y + height);
    context.lineTo(at + height, y);
    context.stroke();
  }
  context.restore();
  if (width < 3 || height < 3) return;
  context.strokeStyle = theme.color(color);
  context.lineWidth = 1.5;
  context.beginPath();
  context.roundRect(x + 0.75, y + 0.75, width - 1.5, height - 1.5, radii);
  context.stroke();
};

const drawTrend = (
  context: Context,
  plot: Extract<ChartImagePlot, { kind: "trend" }>,
  theme: Theme,
  top: number,
) => {
  const font = `15px ${theme.font}`;
  const { formatValue, labels, series } = plot;
  const highest = chartImageMax(series);
  const scale = chartAxis(
    highest,
    series.every(({ values }) =>
      values.every(value => value === null || Number.isInteger(value)),
    ),
  );
  const tickTexts = scale.ticks.map(formatValue);
  const left =
    PADDING +
    Math.max(...tickTexts.map(text => measure(context, text, font))) +
    16;
  const right = PADDING + WIDTH;
  const height = chartImagePlotHeight(plot);
  const bottom = top + height - AXIS_HEIGHT;
  const plotTop = top + 10;
  const slot = (right - left) / Math.max(1, labels.length);
  const x = (index: number) => left + slot * (index + 0.5);
  const y = (value: number) =>
    bottom - (value / scale.max) * (bottom - plotTop);

  scale.ticks.forEach((tick, index) => {
    const at = Math.round(y(tick)) + 0.5;
    context.strokeStyle = theme.border;
    context.lineWidth = 1;
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(left, at);
    context.lineTo(right, at);
    context.stroke();
    drawText(context, tickTexts[index] ?? "", left - 12, at, {
      align: "right",
      color: theme.muted,
      font,
    });
  });

  const widths = labels.map(label => measure(context, label, font));
  for (const index of chartLabelIndexes(widths, right - left)) {
    const half = (widths[index] ?? 0) / 2;
    const at = Math.min(Math.max(x(index), left + half), right - half);
    drawText(context, labels[index] ?? "", at, bottom + AXIS_HEIGHT / 2 + 4, {
      align: "center",
      color: theme.muted,
      font,
    });
  }

  const bars = series.filter(({ kind }) => kind === "bar");
  const barWidth = Math.min(28, slot * 0.7);
  labels.forEach((_, index) => {
    let from = 0;
    const drawn = bars.filter(({ values }) => (values[index] ?? 0) > 0);
    drawn.forEach((bar, position) => {
      const to = from + (bar.values[index] ?? 0);
      const isTop = position === drawn.length - 1;
      const barTop = y(to);
      const barHeight = Math.max(1, y(from) - barTop - (from > 0 ? 2 : 0));
      const radius = isTop ? Math.min(4, barHeight, barWidth / 2) : 0;
      fillMark(context, theme, bar.color, bar.isStriped, {
        height: barHeight,
        radii: [radius, radius, 0, 0],
        width: barWidth,
        x: x(index) - barWidth / 2,
        y: barTop,
      });
      from = to;
    });
  });

  const drawLine = (item: ChartImageSeries) => {
    const color = theme.color(item.color);
    context.strokeStyle = color;
    context.lineWidth = item.style === "dashed" ? 2 : 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.setLineDash(item.style === "dashed" ? [7, 7] : []);
    context.beginPath();
    line<null | number>()
      .defined(value => value !== null)
      .x((_, index) => x(index))
      .y(value => y(value ?? 0))
      .context(context)(item.values);
    context.stroke();
    context.setLineDash([]);

    item.values.forEach((value, index) => {
      if (value === null || !item.marked?.[index]) return;
      context.fillStyle = theme.background;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(x(index), y(value), 5, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    });
  };
  const lines = series.filter(({ kind }) => kind === "line");
  // The period before goes underneath.
  for (const style of ["dashed", "solid"] as const) {
    for (const item of lines) if (item.style === style) drawLine(item);
  }
};

const drawBars = (
  context: Context,
  plot: Extract<ChartImagePlot, { kind: "bars" }>,
  theme: Theme,
  top: number,
) => {
  const font = `17px ${theme.font}`;
  const strong = `600 17px ${theme.font}`;
  const labelWidth =
    Math.max(...plot.rows.map(row => measure(context, row.label, font))) + 24;
  const textWidth =
    Math.max(...plot.rows.map(row => measure(context, row.text, strong))) + 16;
  const left = PADDING + labelWidth;
  const space = WIDTH - labelWidth - textWidth;
  const highest = Math.max(1, ...plot.rows.map(({ value }) => value));

  plot.rows.forEach((row, index) => {
    const middle = top + CHART_IMAGE_ROW.bars * (index + 0.5);
    const width = (row.value / highest) * space;
    drawText(context, row.label, PADDING, middle, {
      color: theme.foreground,
      font,
    });
    if (row.value > 0) {
      context.fillStyle = theme.color(row.color);
      context.beginPath();
      context.roundRect(
        left,
        middle - 12,
        Math.max(4, width),
        24,
        [0, 4, 4, 0],
      );
      context.fill();
    }
    drawText(context, row.text, left + width + 12, middle, {
      color: theme.foreground,
      font: strong,
    });
  });
};

const hatch = (
  context: Context,
  theme: Theme,
  x: number,
  y: number,
  width: number,
  height: number,
) => {
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.strokeStyle = theme.border;
  context.lineWidth = 1.5;
  for (let at = x - height; at < x + width; at += 8) {
    context.beginPath();
    context.moveTo(at, y + height);
    context.lineTo(at + height, y);
    context.stroke();
  }
  context.restore();
};

const drawHeatmap = (
  context: Context,
  plot: Extract<ChartImagePlot, { kind: "heatmap" }>,
  theme: Theme,
  top: number,
) => {
  const font = `15px ${theme.font}`;
  const strong = `600 15px ${theme.font}`;
  const row = CHART_IMAGE_ROW.heatmap;
  const [first = "", second = "", ...weeks] = plot.columns;
  const labelWidth =
    Math.max(
      measure(context, first, strong),
      ...plot.rows.map(({ label }) => measure(context, label, font)),
    ) + 24;
  const sizeWidth =
    Math.max(
      measure(context, second, strong),
      ...plot.rows.map(({ size }) => measure(context, size, font)),
    ) + 24;
  const left = PADDING + labelWidth + sizeWidth;
  const cell = (WIDTH - labelWidth - sizeWidth) / Math.max(1, weeks.length);
  const head = { color: theme.muted, font: strong };

  drawText(context, first, PADDING, top + row / 2, head);
  drawText(context, second, left - 24, top + row / 2, {
    ...head,
    align: "right",
  });
  weeks.forEach((week, index) => {
    drawText(context, week, left + cell * (index + 0.5), top + row / 2, {
      ...head,
      align: "center",
    });
  });

  plot.rows.forEach((cohort, rowIndex) => {
    const y = top + row * (rowIndex + 1);
    drawText(context, cohort.label, PADDING, y + row / 2, {
      color: theme.foreground,
      font,
    });
    drawText(context, cohort.size, left - 24, y + row / 2, {
      align: "right",
      color: theme.muted,
      font,
    });
    cohort.cells.forEach(({ level, text }, index) => {
      const x = left + cell * index + 1;
      const width = cell - 2;
      const height = row - 2;
      if (level === null) {
        hatch(context, theme, x, y + 1, width, height);

        return;
      }
      context.fillStyle = theme.color(cohortColor(level));
      context.strokeStyle = theme.border;
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(x, y + 1, width, height, 4);
      context.fill();
      if (level === 0) context.stroke();
      drawText(context, text, x + width / 2, y + 1 + height / 2, {
        align: "center",
        color: theme.color(cohortTextColor(level)),
        font,
      });
    });
  });
};

const drawLegend = (
  context: Context,
  rows: ReturnType<typeof legendRows>,
  theme: Theme,
  font: string,
  top: number,
) => {
  rows.forEach((row, index) => {
    const y = top + LEGEND_LINE * (index + 0.5);
    for (const { item, x } of row) {
      const at = PADDING + x;
      if (item.style === "dashed") {
        context.strokeStyle = theme.color(item.color);
        context.lineWidth = 2.5;
        context.setLineDash([5, 4]);
        context.beginPath();
        context.moveTo(at, y);
        context.lineTo(at + 18, y);
        context.stroke();
        context.setLineDash([]);
      } else {
        const box = { height: 14, width: 14, x: at + 2, y: y - 7 };
        if (item.style === "unknown") {
          hatch(context, theme, box.x, box.y, box.width, box.height);
        } else {
          fillMark(context, theme, item.color, item.style === "striped", {
            ...box,
            radii: [3, 3, 3, 3],
          });
        }
        context.strokeStyle = theme.border;
        context.lineWidth = 1;
        context.beginPath();
        context.roundRect(box.x, box.y, box.width, box.height, 3);
        if (item.style !== "striped") context.stroke();
      }
      drawText(context, item.label, at + 26, y, { color: theme.muted, font });
    }
  });
};

/**
 * The chart as a PNG on the reader's own theme, with its title, dates, legend
 * and source.
 *
 * @throws When the browser refuses the canvas.
 */
export const renderChartImage = async (
  model: ChartImageModel,
): Promise<Blob> => {
  const theme = readTheme();
  try {
    await Promise.all([
      document.fonts.load(`15px ${theme.font}`),
      document.fonts.load(`600 28px ${theme.font}`),
    ]);
    await document.fonts.ready;

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser gave no 2D canvas context");

    const titleFont = `600 28px ${theme.font}`;
    const textFont = `17px ${theme.font}`;
    const legendFont = `16px ${theme.font}`;
    const title = wrapText(context, model.title, titleFont, WIDTH);
    const subtitle = wrapText(
      context,
      `${model.subtitle} · ${model.unit}`,
      textFont,
      WIDTH,
    );
    const legend = legendRows(context, model.legend, legendFont);
    const source = wrapText(context, model.source, `14px ${theme.font}`, WIDTH);

    const legendTop =
      PADDING +
      title.length * TITLE_LINE +
      subtitle.length * SUBTITLE_LINE +
      16;
    const plotTop = legendTop + legend.length * LEGEND_LINE + 12;
    const plotBottom = plotTop + chartImagePlotHeight(model.plot);
    const height =
      plotBottom + FOOTER_HEIGHT + (source.length - 1) * 20 + PADDING / 2;

    canvas.width = CHART_IMAGE_WIDTH * CHART_IMAGE_SCALE;
    canvas.height = Math.ceil(height * CHART_IMAGE_SCALE);
    context.scale(CHART_IMAGE_SCALE, CHART_IMAGE_SCALE);
    context.fillStyle = theme.background;
    context.fillRect(0, 0, CHART_IMAGE_WIDTH, height);

    title.forEach((text, index) => {
      drawText(context, text, PADDING, PADDING + TITLE_LINE * (index + 0.5), {
        color: theme.foreground,
        font: titleFont,
      });
    });
    subtitle.forEach((text, index) => {
      drawText(
        context,
        text,
        PADDING,
        PADDING + title.length * TITLE_LINE + SUBTITLE_LINE * (index + 0.5) + 4,
        { color: theme.muted, font: textFont },
      );
    });
    drawLegend(context, legend, theme, legendFont, legendTop);

    if (model.plot.kind === "trend") {
      drawTrend(context, model.plot, theme, plotTop);
    } else if (model.plot.kind === "bars") {
      drawBars(context, model.plot, theme, plotTop);
    } else {
      drawHeatmap(context, model.plot, theme, plotTop);
    }

    source.forEach((text, index) => {
      drawText(context, text, PADDING, plotBottom + 30 + index * 20, {
        color: theme.muted,
        font: `14px ${theme.font}`,
      });
    });

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("The browser returned an empty image"));
      }, "image/png");
    });
  } finally {
    theme.remove();
  }
};
