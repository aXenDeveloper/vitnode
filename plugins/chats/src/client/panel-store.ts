import type { PanelSide } from "@/contract/values";

import { createStore, useStore } from "./store";
import { onViewerChange } from "./viewer";

/** Where the global chat's panel stands, so the dock can stay clear of it. */
export interface PanelState {
  isOpen: boolean;
  isPinned: boolean;
  side: PanelSide;
  /** In CSS pixels. */
  width: number;
}

const CLOSED: PanelState = {
  isOpen: false,
  isPinned: false,
  side: "right",
  width: 0,
};

const store = createStore<PanelState>(CLOSED);
onViewerChange(() => store.set(CLOSED));

export const panelState = (): PanelState => store.get();
export const usePanelState = (): PanelState =>
  useStore(store, state => state, CLOSED);

/** The global chat's panel writes its state here whenever it changes. */
export const setPanelState = (change: Partial<PanelState>): void => {
  store.set(state => ({ ...state, ...change }));
};

/** How much of the window's right edge the panel covers, in CSS pixels. */
export const usePanelInset = (): number =>
  useStore(
    store,
    state => (state.isOpen && state.side === "right" ? state.width : 0),
    0,
  );
