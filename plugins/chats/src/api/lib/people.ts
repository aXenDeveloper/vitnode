import type { Context } from "hono";

import { loadPublicPeople } from "@vitnode/api/lib/public-people";

import type { ChatPeople } from "@/contract/messages";

/** Everyone a response names, in one read, keyed the way responses carry them. */
export const loadPeople = async (
  c: Context,
  ids: Iterable<null | number | undefined>,
): Promise<ChatPeople> =>
  Object.fromEntries(await loadPublicPeople(c, [...ids]));
