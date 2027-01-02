import type { Browser, BrowserPage } from "./browser";
import type { PageFacts } from "./page-script";

import { ADMIN_TAB_HEARTBEAT_KEY } from "../../../src/lib/admin-tab-heartbeat";
import { errorMessage } from "../errors";
import {
  callInPage,
  drawnHeight,
  findBrokenImages,
  loadedRows,
  formClosed,
  openFeatureForm,
  readPage,
  revealPage,
} from "./page-script";

export type Device = "desktop" | "phone";

export const DEVICES: Record<Device, { height: number; width: number }> = {
  desktop: { height: 800, width: 1280 },
  phone: { height: 844, width: 390 },
};

/** What the AdminCP's own sign-in form leaves in the browser. */
const MARK_ADMIN_TAB = `localStorage.setItem(${JSON.stringify(ADMIN_TAB_HEARTBEAT_KEY)}, String(Date.now()))`;

const FORM_HEIGHT = 1100;
const LOAD_TIMEOUT_MS = 30_000;
/** Without a request for this long, a loaded page counts as settled. */
const QUIET_MS = 300;
/** A page that polls is never quiet. */
const SETTLE_TIMEOUT_MS = 5000;

export interface FailedRequest {
  method: string;
  /** `null` when the connection failed. */
  status: null | number;
  url: string;
}

/** What one device saw on one page. */
export interface Visit {
  /** The addresses of images that did not load. */
  brokenImages: string[];
  consoleErrors: string[];
  device: Device;
  facts: null | PageFacts;
  failedRequests: FailedRequest[];
  /** The screen with each form of a feature open, like `screenshot`. */
  forms?: readonly FormShot[];
  /** Why the page could not be opened at all. */
  loadError: null | string;
  pageErrors: string[];
  path: string;
  /** JPEG, in base64. */
  screenshot: null | string;
  status: null | number;
}

interface RemoteValue {
  description?: string;
  type: string;
  value?: unknown;
}

const valueText = ({ description, value }: RemoteValue): string =>
  typeof value === "string"
    ? value
    : (description ?? (value === undefined ? "" : JSON.stringify(value)));

/** The text of a `console.error` call, with its `%s` filled in. */
export const consoleText = (values: readonly RemoteValue[]): string => {
  const [first, ...rest] = values.map(valueText);
  if (first === undefined) return "";
  const text = first.replace(/%[sdifoOc]/g, placeholder => {
    const value = rest.shift() ?? "";

    return placeholder === "%c" ? "" : value;
  });

  return [text, ...rest].filter(Boolean).join(" ");
};

interface Recorder {
  onEvent: (method: string, params: Record<string, unknown>) => void;
  settled: () => Promise<void>;
  visit: Visit;
}

const createRecorder = (path: string, device: Device): Recorder => {
  const visit: Visit = {
    brokenImages: [],
    consoleErrors: [],
    device,
    facts: null,
    failedRequests: [],
    loadError: null,
    pageErrors: [],
    path,
    screenshot: null,
    status: null,
  };
  const open = new Map<string, { method: string; url: string }>();
  let mainFrame: string | undefined;
  let loaded = false;
  let quietSince = Date.now();

  const finish = (requestId: string) => {
    if (open.delete(requestId)) quietSince = Date.now();
  };

  const handlers: Record<string, (params: never) => void> = {
    "Log.entryAdded": ({
      entry,
    }: {
      entry: { level: string; source: string; text: string };
    }) => {
      // Failed requests are recorded with their address below.
      if (entry.level === "error" && entry.source !== "network") {
        visit.consoleErrors.push(entry.text);
      }
    },
    "Network.loadingFailed": ({
      canceled,
      requestId,
      type,
    }: {
      canceled?: boolean;
      requestId: string;
      type: string;
    }) => {
      const request = open.get(requestId);
      if (request && !canceled && type !== "Document") {
        visit.failedRequests.push({ ...request, status: null });
      }
      finish(requestId);
    },
    "Network.loadingFinished": ({ requestId }: { requestId: string }) => {
      finish(requestId);
    },
    "Network.requestWillBeSent": ({
      frameId,
      request,
      requestId,
      type,
    }: {
      frameId?: string;
      request: { method: string; url: string };
      requestId: string;
      type: string;
    }) => {
      if (type === "Document") mainFrame ??= frameId;
      if (type === "EventSource" || type === "Ping") return;
      if (!/^https?:/.test(request.url)) return;
      open.set(requestId, { method: request.method, url: request.url });
      quietSince = Date.now();
    },
    "Network.responseReceived": ({
      frameId,
      requestId,
      response,
      type,
    }: {
      frameId?: string;
      requestId: string;
      response: { status: number; url: string };
      type: string;
    }) => {
      if (type === "Document" && frameId === mainFrame) {
        visit.status = response.status;

        return;
      }
      if (response.status < 400) return;
      visit.failedRequests.push({
        method: open.get(requestId)?.method ?? "GET",
        status: response.status,
        url: response.url,
      });
    },
    "Page.loadEventFired": () => {
      loaded = true;
      quietSince = Date.now();
    },
    "Runtime.consoleAPICalled": ({
      args,
      type,
    }: {
      args: RemoteValue[];
      type: string;
    }) => {
      if (type === "error") visit.consoleErrors.push(consoleText(args));
    },
    "Runtime.exceptionThrown": ({
      exceptionDetails: { exception, text },
    }: {
      exceptionDetails: { exception?: RemoteValue; text: string };
    }) => {
      visit.pageErrors.push(exception ? valueText(exception) : text);
    },
  };

  return {
    onEvent: (method, params) => {
      handlers[method]?.(params as never);
    },
    settled: async () => {
      const startedAt = Date.now();
      let loadedAt: null | number = null;
      for (;;) {
        const now = Date.now();
        if (loaded) loadedAt ??= now;
        if (
          loadedAt === null
            ? now - startedAt > LOAD_TIMEOUT_MS
            : (open.size === 0 && now - quietSince >= QUIET_MS) ||
              now - loadedAt > SETTLE_TIMEOUT_MS
        ) {
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    },
    visit,
  };
};

const evaluate = async <T>(
  page: BrowserPage,
  expression: string,
): Promise<T> => {
  const { exceptionDetails, result } = await page.send<{
    exceptionDetails?: { exception?: RemoteValue; text: string };
    result: { value: T };
  }>("Runtime.evaluate", {
    awaitPromise: true,
    expression,
    returnByValue: true,
  });
  if (exceptionDetails) {
    throw new Error(
      exceptionDetails.exception?.description ?? exceptionDetails.text,
    );
  }

  return result.value;
};

const setScreen = async (
  page: BrowserPage,
  device: Device,
  { height, width } = DEVICES[device],
): Promise<unknown> =>
  page.send("Emulation.setDeviceMetricsOverride", {
    deviceScaleFactor: 1,
    height,
    mobile: device === "phone",
    width,
  });

/** How often a page may ask for another height before it counts as endless. */
const MAX_RESIZES = 4;

/**
 * A picture of the top `height` pixels. Chrome can capture past the edge of the
 * screen, but now and then leaves rows out that were never on it, so the screen
 * is made taller first. Not for a page that fills the screen and would grow.
 */
const capture = async (
  page: BrowserPage,
  {
    captureHeight,
    device,
    height,
  }: { captureHeight: number; device: Device; height: number },
): Promise<string> => {
  const screen = DEVICES[device];
  let isBeyond = false;
  let drawn = height;
  if (height > screen.height) {
    const measure = async () => {
      await evaluate(page, callInPage(drawnHeight));
      await evaluate(page, callInPage(loadedRows));

      return evaluate<number>(page, callInPage(drawnHeight));
    };
    let shown = screen.height;
    let total = await measure();
    isBeyond = true;
    for (let attempt = 0; isBeyond && attempt < MAX_RESIZES; attempt++) {
      drawn = Math.max(screen.height, Math.min(total, captureHeight));
      await setScreen(page, device, { ...screen, height: drawn });
      const next = await measure();
      // A section as tall as the screen takes all of what the screen gained.
      if (next > total && next - total === drawn - shown) break;
      // A list that only draws the rows in view finds its height step by step.
      isBeyond =
        Math.max(screen.height, Math.min(next, captureHeight)) !== drawn;
      shown = drawn;
      total = next;
    }
    if (isBeyond) {
      drawn = height;
      await setScreen(page, device);
      await measure();
    }
  }
  const { data } = await page.send<{ data: string }>("Page.captureScreenshot", {
    captureBeyondViewport: isBeyond,
    clip: { height: drawn, scale: 1, width: screen.width, x: 0, y: 0 },
    format: "jpeg",
    quality: 85,
  });

  return data;
};

/** More of them on one page have no room in the picture anyway. */
const MAX_FORMS = 3;

/** A form that adds to a table, as somebody sees it who pressed the button. */
export interface FormShot {
  image: string;
  table: string;
}

/** The screen with each of the page's feature forms open. */
const captureForms = async (
  page: BrowserPage,
  { captureHeight, device }: { captureHeight: number; device: Device },
): Promise<FormShot[]> => {
  const screen = DEVICES[device];
  // Taller than the device, so a long form shows more than its first fields.
  const height = Math.max(screen.height, Math.min(captureHeight, FORM_HEIGHT));
  await setScreen(page, device, { ...screen, height });
  const forms: FormShot[] = [];
  for (let index = 0; index < MAX_FORMS; index++) {
    const table = await evaluate<null | string>(
      page,
      callInPage(openFeatureForm, index),
    );
    if (table === null) break;
    // The free times of an appointment, say.
    await evaluate(page, callInPage(loadedRows));
    await evaluate(page, callInPage(drawnHeight));
    const { data } = await page.send<{ data: string }>(
      "Page.captureScreenshot",
      { format: "jpeg", quality: 85 },
    );
    forms.push({ image: data, table });
    for (const type of ["keyDown", "keyUp"]) {
      await page.send("Input.dispatchKeyEvent", {
        code: "Escape",
        key: "Escape",
        type,
        windowsVirtualKeyCode: 27,
      });
    }
    await evaluate(page, callInPage(formClosed));
  }

  return forms;
};

/** Opens one path like a phone or a desktop and records what goes wrong. */
export const visitPage = async (
  browser: Browser,
  {
    admin,
    captureHeight,
    context,
    device,
    hasForm,
    origin,
    path,
  }: {
    /** Whether the browser holds an AdminCP session. */
    admin: boolean;
    captureHeight: number;
    /** The browser context that holds the visitor's cookies. */
    context: string;
    device: Device;
    /** Whether to open the page's feature form as well. */
    hasForm: boolean;
    origin: URL;
    path: string;
  },
): Promise<Visit> => {
  const { height } = DEVICES[device];
  const { onEvent, settled, visit } = createRecorder(path, device);
  let handle: BrowserPage | null = null;
  const page = await browser.openPage((method, params) => {
    onEvent(method, params);
    // An alert() would hold the page, and this command with it.
    if (method === "Page.javascriptDialogOpening") {
      void handle
        ?.send("Page.handleJavaScriptDialog", { accept: false })
        .catch(() => undefined);
    }
  }, context);
  handle = page;

  try {
    await Promise.all([
      page.send("Page.enable"),
      page.send("Runtime.enable"),
      page.send("Network.enable"),
      page.send("Log.enable"),
      page.send("Emulation.setFocusEmulationEnabled", { enabled: true }),
      setScreen(page, device),
      page.send("Emulation.setTouchEmulationEnabled", {
        enabled: device === "phone",
      }),
      ...(admin
        ? [
            page.send("Page.addScriptToEvaluateOnNewDocument", {
              source: MARK_ADMIN_TAB,
            }),
          ]
        : []),
    ]);
    const { errorText } = await page.send<{ errorText?: string }>(
      "Page.navigate",
      { url: new URL(path, origin).href },
    );
    if (errorText !== undefined) {
      visit.loadError = errorText;

      return visit;
    }
    await settled();
    await evaluate(page, callInPage(revealPage, captureHeight));
    await settled();
    visit.facts = await evaluate<PageFacts>(page, callInPage(readPage));
    visit.brokenImages = await evaluate<string[]>(
      page,
      callInPage(findBrokenImages),
    );
    visit.screenshot = await capture(page, {
      captureHeight,
      device,
      height: Math.max(height, Math.min(visit.facts.height, captureHeight)),
    });
    if (hasForm) {
      visit.forms = await captureForms(page, { captureHeight, device });
    }
  } catch (error) {
    visit.loadError = errorMessage(error);
  } finally {
    await page.close().catch(() => undefined);
  }

  return visit;
};
