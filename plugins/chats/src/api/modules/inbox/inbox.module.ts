import { buildModule } from "@/api/builders";

import { contactsRoute, contactStateRoute } from "./routes/contacts.route";
import { badgeRoute, inboxRoute } from "./routes/inbox.route";

export const inboxModule = buildModule({
  name: "inbox",
  routes: [inboxRoute, badgeRoute, contactsRoute, contactStateRoute],
});
