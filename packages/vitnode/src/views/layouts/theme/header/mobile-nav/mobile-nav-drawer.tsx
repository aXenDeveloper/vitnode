import { lazyDrawer } from "@/components/lazy-drawer";

export const { Drawer: MobileNavDrawer, prepare: prepareMobileNavDrawer } =
  lazyDrawer(
    async () =>
      (await import("./mobile-nav-drawer-content")).MobileNavDrawerContent,
  );

export const { Drawer: MobileUserMenuDrawer, prepare: prepareMenu } =
  lazyDrawer(
    async () =>
      (await import("./mobile-user-menu-drawer")).MobileUserMenuDrawer,
  );
