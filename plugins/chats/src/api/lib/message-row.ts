import { getColumns } from "drizzle-orm";

import { chats_messages } from "@/database/messages";

const { search: _search, ...columns } = getColumns(chats_messages);

/** Every column of a message but the generated search index. Select these, never the whole table. */
export const MESSAGE_COLUMNS = columns;

/** A message as written, without the generated search column. */
export type MessageRow = Omit<typeof chats_messages.$inferSelect, "search">;
