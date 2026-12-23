import { useRouter } from "@tanstack/react-router";
import React from "react";

import { setActiveRuntime } from "./active-runtime";
import { PageTransitionRuntime } from "./runtime";

/**
 * Gives page transitions their direction, keeps the site's frame still and
 * moves focus to the new page. `VitNodeRootProviders` mounts it once.
 */
export const PageTransitions = () => {
  const router = useRouter();

  React.useEffect(() => {
    const runtime = new PageTransitionRuntime(router);
    const unsubscribeNavigate = router.subscribe(
      "onBeforeNavigate",
      runtime.onNavigate,
    );
    const unsubscribeRendered = router.subscribe(
      "onRendered",
      runtime.onRendered,
    );
    document.addEventListener("click", runtime.onClick, true);
    window.addEventListener("popstate", runtime.onPopState, true);
    setActiveRuntime(runtime);

    return () => {
      unsubscribeNavigate();
      unsubscribeRendered();
      document.removeEventListener("click", runtime.onClick, true);
      window.removeEventListener("popstate", runtime.onPopState, true);
      setActiveRuntime(undefined);
      runtime.destroy();
    };
  }, [router]);

  return null;
};
