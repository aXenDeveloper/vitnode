import type { ConversationKind } from "@/contract/values";

import { createStore, useStore } from "./store";

/** One place on screen that shows a conversation. */
export interface Surface {
  conversationId: number;
  element: HTMLElement;
  kind: ConversationKind;
}

const surfaces = new Set<Surface>();
/** The surface the member last clicked, tapped or focused, while they stay in it. */
const current = createStore<null | Surface>(null);

// Menus, pickers and dialogs open in a portal outside the surface that owns
// them. Going into one is not leaving the conversation.
const OWNED_POPUPS =
  "[data-base-ui-portal],[data-floating-ui-portal],[data-vaul-drawer],[role=dialog],[role=alertdialog],[role=menu],[role=listbox]";

const surfaceAt = (target: EventTarget | null): null | Surface | undefined => {
  if (!(target instanceof Element)) return undefined;
  for (const surface of surfaces) {
    if (surface.element.contains(target)) return surface;
  }

  return target.closest(OWNED_POPUPS) ? undefined : null;
};

const onInteraction = (event: Event): void => {
  const surface = surfaceAt(event.target);
  if (surface !== undefined) current.set(surface);
};

let isListening = false;
const listen = (): void => {
  if (isListening) return;
  isListening = true;
  document.addEventListener("focusin", onInteraction, true);
  document.addEventListener("pointerdown", onInteraction, true);
};

/**
 * Announces an expanded thread on screen: the dock's window, the page, the
 * global panel or its widget. Do not register a minimized or closed one. Give
 * the element `tabIndex={-1}`, so a click on its text puts the focus inside.
 * Returns the function that removes it.
 */
export const registerSurface = (surface: Surface): (() => void) => {
  listen();
  surfaces.add(surface);
  if (surface.element.contains(document.activeElement)) current.set(surface);

  return () => {
    surfaces.delete(surface);
    if (current.get() === surface) current.set(null);
  };
};

/** The browser window is in front with this tab showing. */
export const isDocumentActive = (): boolean =>
  document.visibilityState === "visible" && document.hasFocus();

/** The conversation whose surface has the member's focus in this tab. */
export const focusedConversation = (): null | number =>
  isDocumentActive() ? (current.get()?.conversationId ?? null) : null;

/**
 * Whether the member is looking at a conversation in this tab, so a new message
 * in it needs no alert. The global chat needs the focus inside it: being open or
 * pinned is not enough. A private thread also counts as viewed when it is the
 * only one on screen and nothing else has the focus.
 */
export const isViewing = (
  conversationId: number,
  kind: ConversationKind,
): boolean => {
  if (!isDocumentActive()) return false;
  const focused = current.get();
  if (focused) return focused.conversationId === conversationId;
  if (kind === "global") return false;
  // A window and the thread inside it are the same conversation.
  const others = new Set(
    [...surfaces]
      .filter(item => item.kind !== "global")
      .map(item => item.conversationId),
  );

  return others.size === 1 && others.has(conversationId);
};

/** Re-renders with whether this conversation's surface has the focus in this tab. */
export const useIsSurfaceFocused = (conversationId: number): boolean =>
  useStore(
    current,
    surface => surface?.conversationId === conversationId,
    false,
  );
