import { boundViewer } from "./viewer";

const CHANNEL = "vitnode-chats-tabs";
/** Long enough for the other tabs to answer, short enough that a toast still feels live. */
const ANSWER_MS = 120;
const CLAIM_MS = 15_000;
const KEEP_BIDS = 200;

/** What one tab says about an event that all of them received. */
export interface TabBid {
  eventId: string;
  isFocused: boolean;
  /** The member is looking at the event's conversation in this tab. */
  isViewing: boolean;
  isVisible: boolean;
  lastActiveAt: number;
  tab: string;
  viewerId: number;
}

/** This tab handles the event; the flags cover every tab of the browser. */
export interface TabVerdict {
  isAnyVisible: boolean;
  isViewed: boolean;
}

const tab = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
let lastActiveAt = Date.now();
let channel: BroadcastChannel | null = null;
const bids = new Map<string, Map<string, TabBid>>();

/** Whether `a` is the better tab to show something in. */
export const isBetterTab = (a: TabBid, b: TabBid): boolean => {
  if (a.isFocused !== b.isFocused) return a.isFocused;
  if (a.isVisible !== b.isVisible) return a.isVisible;
  if (a.lastActiveAt !== b.lastActiveAt) return a.lastActiveAt > b.lastActiveAt;

  return a.tab > b.tab;
};

const note = (bid: TabBid): Map<string, TabBid> => {
  const round = bids.get(bid.eventId) ?? new Map<string, TabBid>();
  round.set(bid.tab, bid);
  bids.set(bid.eventId, round);
  if (bids.size > KEEP_BIDS) {
    const oldest = bids.keys().next().value;
    if (oldest !== undefined) bids.delete(oldest);
  }

  return round;
};

/** Holds an event for this browser: a slow tab that decides late finds it taken. */
const claim = async (eventId: string): Promise<boolean> => {
  if (typeof navigator === "undefined" || !navigator.locks) return true;

  return await new Promise<boolean>(resolve => {
    navigator.locks
      .request(
        `vitnode-chats:${eventId}`,
        { ifAvailable: true },
        async lock => {
          resolve(lock !== null);
          if (lock) await new Promise(release => setTimeout(release, CLAIM_MS));
        },
      )
      .catch(() => resolve(true));
  });
};

const onActivity = (): void => {
  lastActiveAt = Date.now();
};

/** Starts listening to the browser's other tabs. Returns the function that stops. */
export const joinTabs = (): (() => void) => {
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener("message", (event: MessageEvent<TabBid>) => {
      if (event.data.viewerId === boundViewer()) note(event.data);
    });
  }
  const activity = ["focus", "keydown", "pointerdown"] as const;
  for (const type of activity) {
    window.addEventListener(type, onActivity, { capture: true, passive: true });
  }

  return () => {
    channel?.close();
    channel = null;
    bids.clear();
    for (const type of activity) {
      window.removeEventListener(type, onActivity, { capture: true });
    }
  };
};

/**
 * Decides which one of the browser's tabs handles an event they all received:
 * the one in use, otherwise the visible one used last. Resolves with `null` in
 * every other tab. Each tab answers for itself at the moment of the event, so a
 * tab that crashed or was closed is never counted.
 */
export const electTab = async (
  viewerId: number,
  eventId: string,
  isViewing: boolean,
): Promise<null | TabVerdict> => {
  if (bids.get(eventId)?.has(tab)) return null;
  const isVisible = document.visibilityState === "visible";
  const own: TabBid = {
    eventId,
    isFocused: isVisible && document.hasFocus(),
    isViewing,
    isVisible,
    lastActiveAt,
    tab,
    viewerId,
  };
  note(own);
  if (channel) {
    channel.postMessage(own);
    await new Promise(resolve => setTimeout(resolve, ANSWER_MS));
  }
  const round = [...(bids.get(eventId) ?? new Map([[tab, own]])).values()];
  if (round.some(bid => bid !== own && isBetterTab(bid, own))) return null;
  if (!(await claim(eventId))) return null;

  return {
    isAnyVisible: round.some(bid => bid.isVisible),
    isViewed: round.some(bid => bid.isViewing),
  };
};
