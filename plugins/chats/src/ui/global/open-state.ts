import { panelState, setPanelState } from "@/client/panel-store";
import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

const KEY = "vitnode-chats-global:";
const keyOf = (viewerId: null | number): string => `${KEY}${viewerId}`;

const storage = (): null | Storage => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Blocked by the browser: the panel then starts closed on every page load.
    return null;
  }
};

/** Whether this member had the panel open in this tab before a refresh. */
export const wasPanelOpen = (viewerId: number): boolean =>
  storage()?.getItem(keyOf(viewerId)) === "1";

const isRestored = createStore(false);

/** The panel came back after a refresh: the member did not just open it. */
export const useIsPanelRestored = (): boolean =>
  useStore(isRestored, value => value, false);

/** Brings back the panel this tab had open before a refresh. */
export const restorePanel = (viewerId: number): void => {
  if (!wasPanelOpen(viewerId)) return;
  isRestored.set(true);
  setPanelState({ isOpen: true });
};

/** Opens or closes the panel and keeps that over a refresh of this tab. */
export const setPanelOpen = (viewerId: number, isOpen: boolean): void => {
  if (!isOpen) isRestored.set(false);
  if (panelState().isOpen !== isOpen) setPanelState({ isOpen });
  try {
    if (isOpen) storage()?.setItem(keyOf(viewerId), "1");
    else storage()?.removeItem(keyOf(viewerId));
  } catch {
    // Full or blocked: the same as no storage.
  }
};

onViewerChange(viewerId => {
  const area = storage();
  for (const key of Object.keys(area ?? {})) {
    if (key.startsWith(KEY) && key !== keyOf(viewerId)) area?.removeItem(key);
  }
});
