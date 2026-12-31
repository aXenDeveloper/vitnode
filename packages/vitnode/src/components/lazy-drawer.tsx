import React from "react";

import { trackPromise } from "@/lib/track-promise";

/**
 * Load a controlled drawer on first open. Call `prepare` on focus or press
 * to let it mount synchronously inside a tap once ready. Render `Drawer`
 * from the first open onwards, including while it closes, for exit animations.
 */
export const lazyDrawer = <Props extends object>(
  load: () => Promise<React.ComponentType<Props>>,
) => {
  let loading: React.ReactPromise<React.ComponentType<Props>> | undefined;
  const read = () => (loading ??= trackPromise(load()));
  const prepare = () => {
    if (loading && loading.status !== "rejected") return;
    loading = undefined;
    void read().then(undefined, () => {
      // An unsuccessful preload must not prevent a later tap from retrying.
      loading = undefined;
    });
  };

  const LoadedDrawer = (props: Props) => {
    const Content = React.use(read());

    return <Content {...props} />;
  };

  const Drawer = (props: Props) => (
    <React.Suspense fallback={null}>
      <LoadedDrawer {...props} />
    </React.Suspense>
  );

  return { Drawer, prepare };
};
