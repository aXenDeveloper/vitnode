import { lazyDrawer } from "@/components/lazy-drawer";

export const { Drawer: ProfileCategorySheet, prepare: prepareCategorySheet } =
  lazyDrawer(
    async () => (await import("./profile-category-sheet")).ProfileCategorySheet,
  );

export const { Drawer: ProfileNameSheet, prepare: prepareNameSheet } =
  lazyDrawer(
    async () => (await import("./profile-name-sheet")).ProfileNameSheet,
  );
