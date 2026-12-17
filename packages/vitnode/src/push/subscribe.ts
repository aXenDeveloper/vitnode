import { PUSH_SERVICE_WORKER_PATH } from "./constants";

/**
 * Where push stands in this browser, before asking the API:
 * - `unsupported`: no service workers or Push API.
 * - `ios-install`: iOS/iPadOS Safari, where push needs the site added to the
 *   Home Screen first.
 * - `denied`: notifications are blocked in the browser's site settings.
 * - `default` / `granted`: the browser's notification permission.
 */
export type BrowserPushSupport =
  | "default"
  | "denied"
  | "granted"
  | "ios-install"
  | "unsupported";

const isIosOrIpadOs = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with touch.
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

const isStandalone = (): boolean =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Browser only. */
export const readBrowserPushSupport = (): BrowserPushSupport => {
  const capable =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  if (!capable) {
    return isIosOrIpadOs() && !isStandalone() ? "ios-install" : "unsupported";
  }

  return Notification.permission;
};

/** The browser's current push subscription, if push was turned on here. */
export const getBrowserPushSubscription =
  async (): Promise<null | PushSubscription> => {
    if (!("serviceWorker" in navigator)) return null;
    const registration = await navigator.serviceWorker.getRegistration("/");

    return (await registration?.pushManager.getSubscription()) ?? null;
  };

const applicationServerKey = (base64Url: string): Uint8Array<ArrayBuffer> => {
  const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));

  return Uint8Array.from(binary, char => char.charCodeAt(0));
};

const sameKey = (
  subscription: PushSubscription,
  publicKey: Uint8Array<ArrayBuffer>,
): boolean => {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);

  return (
    bytes.length === publicKey.length &&
    bytes.every((byte, index) => byte === publicKey[index])
  );
};

/**
 * Asks for notification permission, registers the push service worker and
 * subscribes with the site's VAPID key. Call it only from a click, with nothing
 * awaited before it: browsers ignore or penalise permission prompts without a
 * user gesture, and Safari's gesture expires during a slow request. That is why
 * `loadPublicKey` runs only after the member allowed notifications. A
 * subscription made with an older key is replaced. Browser only.
 *
 * @param loadPublicKey - Returns the VAPID public key, or `null` while the site
 * doesn't send push.
 * @returns The subscription to store with the API, or why there is none.
 */
export const subscribeBrowserToPush = async (
  loadPublicKey: () => Promise<null | string>,
): Promise<
  | { status: "denied" | "unsupported" }
  | { status: "granted"; subscription: PushSubscription }
> => {
  const support = readBrowserPushSupport();
  if (support === "unsupported" || support === "ios-install") {
    return { status: "unsupported" };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { status: "denied" };

  const publicKey = await loadPublicKey();
  if (!publicKey) return { status: "unsupported" };

  const registration = await navigator.serviceWorker.register(
    PUSH_SERVICE_WORKER_PATH,
    { scope: "/" },
  );
  await navigator.serviceWorker.ready;
  const key = applicationServerKey(publicKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing && sameKey(existing, key)) {
    return { status: "granted", subscription: existing };
  }
  await existing?.unsubscribe();

  return {
    status: "granted",
    subscription: await registration.pushManager.subscribe({
      applicationServerKey: key,
      userVisibleOnly: true,
    }),
  };
};

/** Turns push off in this browser. The API row is removed separately. Browser only. */
export const unsubscribeBrowserFromPush = async (): Promise<void> => {
  await (await getBrowserPushSubscription())?.unsubscribe();
};
