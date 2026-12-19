/**
 * A guest's dismissals, kept for the browser session only: the tab forgets
 * them when it closes and nothing reaches the server. Keyed by announcement
 * id, holding the content revision that was dismissed.
 */
const STORAGE_KEY = "vitnode:announcements:dismissed";
const EMPTY: Readonly<Record<string, number>> = Object.freeze({});

let cache: Readonly<Record<string, number>> | null = null;
const listeners = new Set<() => void>();

const read = (): Readonly<Record<string, number>> => {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "{}",
    );
    cache =
      parsed && typeof parsed === "object"
        ? Object.fromEntries(
            Object.entries(parsed).filter(
              (entry): entry is [string, number] =>
                typeof entry[1] === "number",
            ),
          )
        : EMPTY;
  } catch {
    cache = EMPTY;
  }

  return cache;
};

export const subscribeGuestDismissals = (listener: () => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const guestDismissalsSnapshot = (): Readonly<Record<string, number>> =>
  typeof window === "undefined" ? EMPTY : read();

export const guestDismissalsServerSnapshot = (): Readonly<
  Record<string, number>
> => EMPTY;

/** Remembers a dismissal for this session; at most the 50 newest are kept. */
export const dismissForGuest = (id: number, contentRevision: number): void => {
  const next = Object.fromEntries(
    [...Object.entries(read()), [String(id), contentRevision] as const].slice(
      -50,
    ),
  );
  cache = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage off or full: the dismissal still holds for this page view.
  }
  for (const listener of listeners) listener();
};
