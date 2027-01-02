import { randomBytes } from "node:crypto";

import type { DatabaseHandle } from "../db/database";
import type { SiteAccount } from "./accounts";

import { PasswordModel } from "../../../src/models/password";
import { TEMPORARY_MEMBER_EMAIL } from "../../../src/trial/temporary-member";
import { createDatabaseServices } from "../db/database";
import { withQuietOutput } from "../ui/capture-output";

export interface TemporaryMember {
  account: SiteAccount;
  /** Deletes the account and closes the connection. */
  remove: () => Promise<void>;
}

const LOCAL_DATABASE = / @ (?:localhost|127\.0\.0\.1|::1)(?::\d+)?$/;
const REMOVE = `delete from "core_users" where "email" = '${TEMPORARY_MEMBER_EMAIL}'`;

/**
 * Adds a member to a site that has none yet, so that its pages are seen as one,
 * and nobody is told about it. What an interrupted check left behind goes first.
 */
export const addTemporaryMember = async ({
  query,
}: Pick<DatabaseHandle, "query">): Promise<SiteAccount> => {
  const password = randomBytes(18).toString("base64url");
  const hash = await new PasswordModel().encryptPassword(password);
  // Nobody else has this name.
  const suffix = randomBytes(4).toString("hex");
  await query(REMOVE);
  await query(
    `insert into "core_users" ("nameCode", "name", "email", "password", "avatarColor", "emailVerified", "roleId")
     select 'vitnode-check-${suffix}', 'vitnode-check-${suffix}', '${TEMPORARY_MEMBER_EMAIL}', '${hash}', '0f766e', true, "id"
     from "core_roles" where "default" order by "id" limit 1`,
  );

  return {
    email: TEMPORARY_MEMBER_EMAIL,
    name: "a member",
    password,
    suggestions: [],
  };
};

/**
 * {@link addTemporaryMember} in the database of the app in `root`. Resolves
 * with `null` when that is on another computer.
 */
export const openTemporaryMember = async (
  root: string,
): Promise<null | TemporaryMember> =>
  withQuietOutput(false, async () => {
    const services = createDatabaseServices(root);
    const db = await services.open(await services.drizzleConfig());
    try {
      if (!LOCAL_DATABASE.test(db.location ?? "")) {
        await db.close();

        return null;
      }

      const account = await addTemporaryMember(db);
      let removed: Promise<void> | undefined;

      return {
        account,
        remove: async () => {
          // Asked for at the end of the check, and again when it cleans up.
          removed ??= db
            .query(REMOVE)
            .then(() => undefined)
            .finally(async () => db.close());
          await removed;
        },
      };
    } catch (error) {
      await db.close();
      throw error;
    }
  });
