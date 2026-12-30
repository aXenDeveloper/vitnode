import { buildModule } from "@/api/builders";

import {
  changesRoute,
  historyRoute,
  pinsRoute,
  searchRoute,
  sharedRoute,
} from "./routes/read.route";
import {
  addReactionRoute,
  deleteMessageRoute,
  editMessageRoute,
  forwardRoute,
  pinRoute,
  removeReactionRoute,
  sendMessageRoute,
  unpinRoute,
} from "./routes/write.route";

export const messagesModule = buildModule({
  name: "messages",
  routes: [
    historyRoute,
    changesRoute,
    searchRoute,
    pinsRoute,
    sharedRoute,
    sendMessageRoute,
    editMessageRoute,
    deleteMessageRoute,
    addReactionRoute,
    removeReactionRoute,
    pinRoute,
    unpinRoute,
    forwardRoute,
  ],
});
