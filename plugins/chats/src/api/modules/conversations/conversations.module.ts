import { buildModule } from "@/api/builders";

import {
  acceptRequestRoute,
  closeConversationRoute,
  declineRequestRoute,
  reopenConversationRoute,
  startDirectRoute,
} from "./routes/direct.route";
import {
  conversationMembersRoute,
  showConversationRoute,
} from "./routes/show.route";
import {
  conversationStateRoute,
  readConversationRoute,
} from "./routes/state.route";

export const conversationsModule = buildModule({
  name: "conversations",
  routes: [
    startDirectRoute,
    showConversationRoute,
    conversationMembersRoute,
    conversationStateRoute,
    readConversationRoute,
    acceptRequestRoute,
    declineRequestRoute,
    closeConversationRoute,
    reopenConversationRoute,
  ],
});
