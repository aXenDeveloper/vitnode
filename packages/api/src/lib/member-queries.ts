import type { Context } from "hono";

import type { PermissionStaffResource } from "./permission-staff";
import type { Queries } from "./query-resource";
import type { ResourceContract } from "./resource-contract";
import type {
  ModeratorStaffPermissionRef,
  StaffPermissionRef,
} from "./staff-permissions";

import { checkStaffPermission } from "./check-staff-permission";
import { queryOperations } from "./query-resource";
import { buildRoute } from "./route";
import { staffPermissionArgs } from "./staff-permissions";

const isModerator = (ref: StaffPermissionRef) => ref.staffType === "moderator";

const memberScope = (c: Context) => {
  const user = c.get("user");
  if (!user) return null;

  return {
    user,
    db: c.get("db"),
    can: async (
      ref: ModeratorStaffPermissionRef,
      resource?: PermissionStaffResource,
    ) =>
      isModerator(ref) &&
      (await checkStaffPermission(c, {
        ...staffPermissionArgs(ref),
        type: "moderator",
        resource,
      })),
  };
};

export type MemberScope = NonNullable<ReturnType<typeof memberScope>>;

/** Public member routes only. AdminCP authentication is a separate boundary. */
export function memberQueries<
  Plugin extends string,
  Path extends string,
  Input,
  Data,
  Payload,
>(
  options: Queries<MemberScope, Input, Data, Payload> & {
    pluginId: Plugin;
    path: Path;
  },
) {
  return memberOperations(options, queryOperations(options));
}

export function memberOperations<
  Plugin extends string,
  Path extends string,
  Input,
  Data,
  Payload,
>(
  options: {
    contract: ResourceContract<Input, Data, Payload>;
    path: Path;
    pluginId: Plugin;
  },
  operations: {
    read: (scope: MemberScope, query: Record<string, string>) => Promise<Data>;
    write: (scope: MemberScope, input: Input) => Promise<boolean>;
  },
) {
  const { contract, path, pluginId } = options;
  const { read, write } = operations;
  const unauthorized = { description: "Sign in required" };

  const get = buildRoute({
    pluginId,
    route: {
      method: "get",
      path,
      responses: {
        200: {
          description: "Private result",
          content: { "application/json": { schema: contract.output } },
        },
        400: { description: "Invalid query" },
        401: unauthorized,
      },
    },
    handler: async c => {
      c.header("Cache-Control", "private, no-store");
      const scope = memberScope(c);
      if (!scope) return c.body(null, 401);

      return c.json(
        await read(scope, Object.fromEntries(new URL(c.req.url).searchParams)),
        200,
      );
    },
  });

  const post = buildRoute({
    pluginId,
    rateLimit: "contentWrite",
    route: {
      method: "post",
      path,
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: contract.input } },
        },
      },
      responses: {
        204: { description: "Saved" },
        400: { description: "Invalid input" },
        401: unauthorized,
        409: { description: "Change rejected" },
        415: { description: "JSON required" },
      },
    },
    handler: async c => {
      c.header("Cache-Control", "private, no-store");
      const scope = memberScope(c);
      if (!scope) return c.body(null, 401);
      const type = c.req.header("content-type")?.split(";")[0];
      if (type?.trim().toLowerCase() !== "application/json") {
        return c.body(null, 415);
      }
      const accepted = await write(scope, c.req.valid("json"));

      return accepted ? c.body(null, 204) : c.body(null, 409);
    },
  });

  return [get, post];
}
