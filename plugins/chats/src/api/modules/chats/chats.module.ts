import { buildModule } from "@/api/builders";
import { chatsCronJobs, chatsQueueTasks } from "@/api/jobs";
import { chatsPendingListeners } from "@/api/jobs/listeners";
import { chatsLiveListeners } from "@/api/lib/live/listeners";
import { chatsLiveWebSocket } from "@/api/lib/live/socket";

/** Everything of the plugin that runs outside a request. */
export const chatsModule = buildModule({
  name: "chats",
  routes: [],
  cronJobs: chatsCronJobs,
  events: [...chatsPendingListeners, ...chatsLiveListeners],
  queueTasks: chatsQueueTasks,
  webSockets: [chatsLiveWebSocket],
});
