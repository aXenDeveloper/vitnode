export interface RecentItem {
  itemType: string;
  itemId: string;
}
const empty: RecentItem[] = [];
let records = empty;
let reader = "";
const listeners = new Set<() => void>();

export const remember = (previous: RecentItem[], item: RecentItem) =>
  [
    item,
    ...previous.filter(
      row => row.itemType !== item.itemType || row.itemId !== item.itemId,
    ),
  ].slice(0, 20);
export const readRecent = (viewer: string) =>
  reader === viewer ? records : empty;
export const subscribeRecent = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const rememberRecent = (viewer: string, item: RecentItem | null) => {
  if (typeof window === "undefined") return;
  records = item ? remember(readRecent(viewer), item) : empty;
  reader = viewer;
  for (const notify of listeners) notify();
};
