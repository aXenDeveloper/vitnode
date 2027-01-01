import { buildModule } from "@/api/builders";

import {
  listPrefixesRoute,
  prefixChoicesRoute,
  prefixForumsRoute,
} from "./list.route";
import {
  createPrefixRoute,
  deletePrefixRoute,
  mergePrefixRoute,
  updatePrefixRoute,
} from "./write.route";

/** AdminCP → Forum → Prefixes. */
export const prefixesAdminModule = buildModule({
  name: "prefixes",
  routes: [
    listPrefixesRoute,
    prefixForumsRoute,
    prefixChoicesRoute,
    createPrefixRoute,
    updatePrefixRoute,
    mergePrefixRoute,
    deletePrefixRoute,
  ],
});
