import type { MemberScope } from "./member-queries";
import type { QueryActions } from "./query-actions";

import { memberOperations } from "./member-queries";
import { actionOperations } from "./query-actions";

/** Run action queries through the native member route guards. */
export function memberActions<Plugin extends string, Path extends string, User>(
  options: QueryActions<User> & {
    actor: (member: MemberScope) => User | Promise<User>;
    pluginId: Plugin;
    path: Path;
  },
) {
  const operations = actionOperations(options);
  const scope = async (member: MemberScope) => ({
    db: member.db,
    user: await options.actor(member),
  });

  return memberOperations(
    {
      pluginId: options.pluginId,
      path: options.path,
      contract: operations.contract,
    },
    {
      read: async member => operations.read(await scope(member)),
      write: async (member, input) =>
        operations.write(await scope(member), input),
    },
  );
}
