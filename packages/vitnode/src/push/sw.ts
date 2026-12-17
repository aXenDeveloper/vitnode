/**
 * The web push service worker VitNode serves at `/sw.js`. Push only: it shows
 * notifications and opens them, and caches nothing, so it can never serve a
 * stale page.
 *
 * `pushServiceWorker` is serialized with `Function.prototype.toString` into the
 * served script, so it must stay self-contained: no imports, no references to
 * anything outside its own body.
 */

/** The JSON the API sends in each push message (`PushMessage` in `@vitnode/api`). */
export interface PushServiceWorkerMessage {
  body?: string;
  notificationId?: number;
  tag?: string;
  title: string;
  url: string;
  v: 1;
}

/** What the served worker is told about the site. */
export interface PushServiceWorkerOptions {
  /** The notification icon: the web app manifest's first non-maskable icon. */
  icon?: string;
}

interface WindowClientLike {
  focus: () => Promise<unknown>;
  navigate: (url: string) => Promise<unknown>;
  url: string;
}

interface ExtendableEventLike {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface PushEventLike extends ExtendableEventLike {
  data: null | { json: () => unknown };
}

interface NotificationClickEventLike extends ExtendableEventLike {
  notification: { close: () => void; data?: { url?: unknown } };
}

/** The parts of `ServiceWorkerGlobalScope` the worker uses. */
export interface PushServiceWorkerScope {
  addEventListener: ((
    type: "push",
    listener: (event: PushEventLike) => void,
  ) => void) &
    ((
      type: "notificationclick",
      listener: (event: NotificationClickEventLike) => void,
    ) => void) &
    ((
      type: "activate" | "install",
      listener: (event: ExtendableEventLike) => void,
    ) => void);
  clients: {
    claim: () => Promise<void>;
    matchAll: (options: {
      includeUncontrolled: boolean;
      type: "window";
    }) => Promise<readonly WindowClientLike[]>;
    openWindow: (url: string) => Promise<unknown>;
  };
  location: { origin: string };
  registration: {
    showNotification: (
      title: string,
      options: {
        body?: string;
        data?: { notificationId?: number; url: string };
        icon?: string;
        tag?: string;
      },
    ) => Promise<void>;
  };
  skipWaiting: () => Promise<void>;
}

export function pushServiceWorker(
  sw: PushServiceWorkerScope,
  options: PushServiceWorkerOptions,
): void {
  // A new version takes over at once: there are no caches to migrate.
  sw.addEventListener("install", event => {
    event.waitUntil(sw.skipWaiting());
  });
  sw.addEventListener("activate", event => {
    event.waitUntil(sw.clients.claim());
  });

  const sameOriginUrl = (value: unknown): string => {
    try {
      const url = new URL(
        typeof value === "string" ? value : "/",
        sw.location.origin,
      );

      return url.origin === sw.location.origin
        ? url.href
        : new URL("/", sw.location.origin).href;
    } catch {
      return new URL("/", sw.location.origin).href;
    }
  };

  sw.addEventListener("push", event => {
    let message: Partial<PushServiceWorkerMessage> = {};
    try {
      message = event.data?.json() ?? {};
    } catch {
      // Still shown below: browsers require a visible notification for every
      // push (userVisibleOnly).
    }
    const title =
      typeof message.title === "string" && message.title
        ? message.title
        : sw.location.origin;

    event.waitUntil(
      sw.registration.showNotification(title, {
        body: typeof message.body === "string" ? message.body : undefined,
        data: {
          notificationId:
            typeof message.notificationId === "number"
              ? message.notificationId
              : undefined,
          url: sameOriginUrl(message.url),
        },
        icon: options.icon,
        tag: typeof message.tag === "string" ? message.tag : undefined,
      }),
    );
  });

  sw.addEventListener("notificationclick", event => {
    event.notification.close();
    const url = sameOriginUrl(event.notification.data?.url);

    event.waitUntil(
      (async () => {
        const windows = await sw.clients.matchAll({
          includeUncontrolled: true,
          type: "window",
        });
        const open = windows.find(
          client => new URL(client.url).origin === sw.location.origin,
        );
        if (open) {
          await open.focus();
          await open.navigate(url);

          return;
        }
        await sw.clients.openWindow(url);
      })(),
    );
  });
}

/** The service worker script, ready to serve as `/sw.js`. */
export const buildPushServiceWorkerSource = (
  options: PushServiceWorkerOptions,
): string =>
  `"use strict";\n(${pushServiceWorker.toString()})(self, ${JSON.stringify(options)});\n`;
