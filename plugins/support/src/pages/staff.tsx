import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";

import { Workspace } from "./workspace";

export const route = defineRoute({
  head: ({ t }) => ({
    title: t("@vitnode/support.inbox.team"),
    robots: "noindex, nofollow",
  }),
});

export default function Staff() {
  return <Workspace staff />;
}
