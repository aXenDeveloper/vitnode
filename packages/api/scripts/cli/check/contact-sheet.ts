import type { Browser } from "./browser";
import type { Device, Visit } from "./visit";

import { DEVICES } from "./visit";

/** The longest side of the sheet: what image models still read at full size. */
const MAX_SIDE = 1600;
/** As much of a page as is worth showing smaller for, in CSS pixels. */
const TARGET_HEIGHT = 2000;
/** Body text stays readable down to here. */
const MIN_SCALE = 0.45;
const PADDING = 16;
const GAP = 12;
const CAPTION = 26;

const CELL_WIDTH = DEVICES.desktop.width + DEVICES.phone.width;

export interface SheetLayout {
  /** How much of a page is captured, from its top, in CSS pixels. */
  captureHeight: number;
  columns: number;
  scale: number;
}

/**
 * The grid that shows the most of `count` pages at a readable size, and with
 * many pages the largest one that shows a screen of each. Every cell holds the
 * desktop and the phone capture side by side.
 */
export const planSheet = (count: number): SheetLayout => {
  const layouts = Array.from({ length: count }, (_, index): SheetLayout => {
    const columns = index + 1;
    const rows = Math.ceil(count / columns);
    const width = (MAX_SIDE - PADDING * (columns + 1)) / columns - GAP;
    const height = (MAX_SIDE - PADDING * (rows + 1)) / rows - CAPTION;
    const scale = Math.min(
      1,
      width / CELL_WIDTH,
      height / DEVICES.phone.height,
      Math.max(MIN_SCALE, height / TARGET_HEIGHT),
    );

    return {
      captureHeight: Math.min(TARGET_HEIGHT, Math.floor(height / scale)),
      columns,
      scale,
    };
  });

  const readable = layouts.filter(({ scale }) => scale >= MIN_SCALE);

  return readable.length > 0
    ? readable.reduce((best, layout) =>
        layout.captureHeight > best.captureHeight ? layout : best,
      )
    : layouts.reduce((best, layout) =>
        layout.scale > best.scale ? layout : best,
      );
};

const escapeHtml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

export interface SheetPage {
  caption: string;
  failed: boolean;
  /** Shows the form that adds to this table instead of the page. */
  form?: string;
  visits: readonly Visit[];
}

export const sheetHtml = (
  pages: readonly SheetPage[],
  { columns, scale }: SheetLayout,
): string => {
  const shot = (
    { form, visits }: Pick<SheetPage, "form" | "visits">,
    device: Device,
  ) => {
    const visit = visits.find(item => item.device === device);
    const image =
      form === undefined
        ? visit?.screenshot
        : visit?.forms?.find(({ table }) => table === form)?.image;
    const width = Math.floor(DEVICES[device].width * scale);

    return image
      ? `<img width="${String(width)}" src="data:image/jpeg;base64,${image}">`
      : `<p style="width:${String(width)}px">Not loaded</p>`;
  };

  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{background:#d4d4d8;color:#18181b;font:600 15px/${String(CAPTION)}px system-ui,sans-serif;width:max-content}
main{display:grid;gap:${String(PADDING)}px;grid-template-columns:repeat(${String(columns)},max-content);padding:${String(PADDING)}px}
h2{font:inherit;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:0;min-width:100%}
h2.failed{color:#b91c1c}
div{align-items:flex-start;display:flex;gap:${String(GAP)}px}
img,p{background:#fff;display:block}
p{height:80px;padding:8px}
</style><main>${pages
    .map(
      ({ caption, failed, ...page }) =>
        `<section><h2${failed ? ' class="failed"' : ""}>${escapeHtml(caption)}</h2><div>${shot(page, "desktop")}${shot(page, "phone")}</div></section>`,
    )
    .join("")}</main>`;
};

/** Draws the sheet in the same browser. Resolves with a PNG. */
export const renderSheet = async (
  browser: Browser,
  html: string,
): Promise<Buffer> => {
  const page = await browser.openPage(() => undefined);
  try {
    const { frameTree } = await page.send<{
      frameTree: { frame: { id: string } };
    }>("Page.getFrameTree");
    await page.send("Emulation.setDeviceMetricsOverride", {
      deviceScaleFactor: 1,
      height: MAX_SIDE,
      mobile: false,
      width: MAX_SIDE,
    });
    await page.send("Page.setDocumentContent", {
      frameId: frameTree.frame.id,
      html,
    });
    const { result } = await page.send<{
      result: { value: { height: number; width: number } };
    }>("Runtime.evaluate", {
      awaitPromise: true,
      expression:
        "Promise.all([...document.images].map(image => image.decode())).then(() => { const box = document.querySelector('main').getBoundingClientRect(); return { height: Math.ceil(box.height), width: Math.ceil(box.width) }; })",
      returnByValue: true,
    });
    const { data } = await page.send<{ data: string }>(
      "Page.captureScreenshot",
      {
        captureBeyondViewport: true,
        clip: {
          height: Math.min(result.value.height, MAX_SIDE),
          scale: 1,
          width: Math.min(result.value.width, MAX_SIDE),
          x: 0,
          y: 0,
        },
        format: "png",
      },
    );

    return Buffer.from(data, "base64");
  } finally {
    await page.close().catch(() => undefined);
  }
};
