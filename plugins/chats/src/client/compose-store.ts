import { createStore, useStore } from "./store";
import { onViewerChange } from "./viewer";

const isCreatingGroup = createStore(false);
onViewerChange(() => isCreatingGroup.set(false));

/** Opens the new group dialog. The overlay holds it, so the menu it was opened from can close. */
export const setCreateGroupOpen = (isOpen: boolean): void => {
  isCreatingGroup.set(isOpen);
};

export const useIsCreateGroupOpen = (): boolean =>
  useStore(isCreatingGroup, isOpen => isOpen, false);
