import type { MemberScope } from "./member-queries";
import type {
  ActionMap,
  FieldMap,
  RecordContract,
  RecordData,
  RecordInput,
} from "./record-contract";
import type { RecordOptions } from "./record-store";

import { memberOperations } from "./member-queries";
import { recordOperations } from "./record-store";

/** Use the regular member guards and resolve role information only once per request. */
export function memberRecords<
  Plugin extends string,
  Path extends string,
  User,
  State extends Record<string, unknown>,
  F extends FieldMap,
  A extends ActionMap,
>(
  options: RecordOptions<User, State, A> & {
    actor: (scope: MemberScope) => User | Promise<User>;
    contract: RecordContract<F, A>;
    pluginId: Plugin;
    path: Path;
  },
) {
  const operations = recordOperations(options.contract, options);
  const scope = async (member: MemberScope) => ({
    db: member.db,
    user: await options.actor(member),
  });

  return memberOperations<Plugin, Path, RecordInput, RecordData<F>, unknown>(
    options,
    {
      read: async (member, query) =>
        operations.read(await scope(member), query),
      write: async (member, input) =>
        operations.write(await scope(member), input),
    },
  );
}
