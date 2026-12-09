import React from "react";

/**
 * `true` inside the AdminCP's menu preview: menu links render as plain
 * anchors whose clicks do nothing, so the preview never leaves the AdminCP
 * and hovering it never preloads a public page.
 */
export const NavPreviewContext = React.createContext(false);
