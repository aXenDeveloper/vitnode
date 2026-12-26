import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";

import { Library } from "./catalog";
import { warm } from "./shell";

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context }) =>
    await warm(context.queryClient, {
      type: "catalog",
      filters: { mine: true },
    }),
  head: ({ t }) => ({
    title: t("@vitnode/course.learn.mine"),
    robots: "noindex, nofollow",
  }),
});

const Enrolled = () => <Library mine />;
export default Enrolled;
