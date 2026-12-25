import { buildCron } from "@vitnode/api/lib/cron";

import { announceChangesTask } from "@/api/lib/announce-changes";
import { dropFilesTask } from "@/api/lib/files-cleanup";
import { purgeConversationTask } from "@/api/lib/purge";
import { cleanUpChats } from "@/api/lib/retention";
import {
  dispatchDueScheduled,
  sendScheduledTask,
} from "@/api/lib/scheduled-dispatch";

/** For the top-level `chats` module's `cronJobs`. */
export const chatsCronJobs = [
  buildCron({
    name: "send-scheduled",
    description: "Sends chat messages that are due",
    schedule: "* * * * *",
    handler: dispatchDueScheduled,
  }),
  buildCron({
    name: "clean-up",
    description:
      "Deletes chat messages past their retention, unsent files and expired invitations",
    schedule: "17 * * * *",
    handler: cleanUpChats,
  }),
];

/** For the top-level `chats` module's `queueTasks`. */
export const chatsQueueTasks = [
  announceChangesTask,
  dropFilesTask,
  purgeConversationTask,
  sendScheduledTask,
];
