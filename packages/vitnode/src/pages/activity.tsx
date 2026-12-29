import { defineRoute } from "../tanstack/plugin-routes";
import { loadDiscoverRoute } from "../tanstack/search/discover-route";

export { default } from "./discover";

// Keep direct /activity links without indexing the same stream twice.
export const route = defineRoute({
  load: async ({ context, t }) => await loadDiscoverRoute({ ...context, t }),
  head: ({ loaderData }) => ({ robots: "noindex, follow", ...loaderData }),
});
