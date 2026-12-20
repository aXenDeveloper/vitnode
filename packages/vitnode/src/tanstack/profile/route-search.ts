import { isPluginProfileTabId } from "@/lib/profile-menu";

export const PROFILE_NAMESPACES = [
  "core.follow",
  "core.global",
  "core.profile",
  "core.profile_fields",
  "core.reactions",
  "core.search",
  "core.tags",
] as const;

/** The profile's query string: `?tab=` names the open tab, `?view=all` browses all content. */
export interface ProfileRouteSearch {
  /** A plugin tab's id; missing means Timeline. */
  tab?: string;
  /** `all`: every piece of the member's content, by type, instead of the tabs. */
  view?: "all";
}

/** Keeps `?tab=` only when it looks like a tab id (and isn't the default), and `?view=` only when it's `all`. */
export const normalizeProfileSearch = (
  input: Record<string, unknown>,
): ProfileRouteSearch => ({
  ...(typeof input.tab === "string" &&
  input.tab.length <= 64 &&
  isPluginProfileTabId(input.tab)
    ? { tab: input.tab }
    : {}),
  ...(input.view === "all" ? { view: "all" as const } : {}),
});
