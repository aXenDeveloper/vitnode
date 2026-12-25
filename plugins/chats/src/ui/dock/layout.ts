import type { DockWindow } from "@/client/dock-store";

/** What the dock and its full-screen thread are given. */
export interface DockLayoutProps {
  /** Conversations without a window on screen, to be shown as something small. */
  folded: readonly DockWindow[];
  /** A thread fills the screen by itself, so only the folded ones are drawn. */
  isFullScreen: boolean;
  onConversation: (key: string, conversationId: number) => void;
  /** Distance of the dock from the right edge, clear of the global chat's panel. */
  right: number;
  /** The windows there is room for, the first one nearest to the corner. */
  shown: readonly DockWindow[];
  viewerId: number;
}

/** Above the phone's bottom bar and the home indicator. */
export const FLOATING_BOTTOM =
  "bottom-[calc(var(--mobile-nav-offset,0px)+max(1rem,env(safe-area-inset-bottom)))]";
