import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { MemberScope } from "./member-queries";
import type { RelationOptions } from "./relational-query";

import { memberOperations } from "./member-queries";
import { relationOperations } from "./relational-query";

/** Native VitNode routes retain site, member, terms, MFA and write guards. */
export function memberRelations<
  Plugin extends string,
  Path extends string,
  User,
  Input = Record<string, unknown>,
>(
  options: RelationOptions<User, Input> & {
    actor: (member: MemberScope) => User | Promise<User>;
    pluginId: Plugin;
    path: Path;
  },
) {
  const ops = relationOperations(options);
  const scope = async (member: MemberScope) => ({
    db: member.db,
    user: await options.actor(member),
  });
  const output = z.object({
    rows: z.array(z.record(z.string(), z.unknown())),
    next: z.string().nullable(),
    meta: z.record(z.string(), z.unknown()).optional(),
  });

  return memberOperations(
    {
      pluginId: options.pluginId,
      path: options.path,
      contract: { input: ops.input, output },
    },
    {
      read: async (member, query) => {
        const page = await ops.read(await scope(member), query);
        if (!page) throw new HTTPException(400);

        return page;
      },
      write: async (member, input) => ops.write(await scope(member), input),
    },
  );
}
