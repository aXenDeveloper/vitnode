import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { manifest } from "./builders";
import { checkoutsModule } from "./checkouts";
import { purchasesModule } from "./purchases";

/** The shop at `/shop`, and the provider's own pages. */
export const localPaymentsPlugin = () =>
  buildApiPlugin({ manifest, modules: [checkoutsModule, purchasesModule] });
