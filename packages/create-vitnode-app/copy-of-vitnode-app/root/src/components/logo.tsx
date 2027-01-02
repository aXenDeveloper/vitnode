import { SiteMark } from "@vitnode/core/tanstack/home";

import { home } from "@/home";

/**
 * The site's logo in the header, on sign-in pages and in the AdminCP. Swap it
 * for an `<img>` or `<svg>`, or upload one in AdminCP → System → General.
 */
export const Logo = () => <SiteMark icon={home.icon}>{"{{TITLE}}"}</SiteMark>;
