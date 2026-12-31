import type { Context } from "hono";

import { and, count, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_languages } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { userCreatedEvent } from "@/events/users";
import { canonicalizeEmail } from "@/lib/email-canonical";
import { removeSpecialCharacters } from "@/lib/special-characters";
import { generateAvatarColor } from "@/modules/users/lib/avatar-color";

import {
  type AccountDatabase,
  insertAccount,
  lockSignUps,
} from "./insert-account";

const getDefaultData = async (
  c: Context,
  db: AccountDatabase,
): Promise<{
  emailVerified: boolean;
  roleId: number;
}> => {
  const [countUsers] = await db.select({ count: count() }).from(core_users);

  if (countUsers.count === 0) {
    const [defaultRole] = await db
      .select({
        id: core_roles.id,
      })
      .from(core_roles)
      .where(and(eq(core_roles.default, false), eq(core_roles.root, true)))
      .limit(1);

    if (!defaultRole) {
      throw new HTTPException(400, {
        message: "Default group not found.",
      });
    }

    return {
      roleId: defaultRole.id,
      emailVerified: true,
    };
  }

  const [defaultRole] = await db
    .select({
      id: core_roles.id,
    })
    .from(core_roles)
    .where(and(eq(core_roles.default, true), eq(core_roles.root, false)))
    .limit(1);

  if (!defaultRole) {
    throw new HTTPException(400, {
      message: "Default role not found.",
    });
  }

  return {
    roleId: defaultRole.id,
    emailVerified: !c.get("core").email?.adapter,
  };
};

/**
 * Creates an account. `inTransaction` runs in the account's own transaction
 * right after the insert - a throw there rolls the account back, so a
 * record that must exist with the account (the Terms acceptance) commits
 * with it or not at all.
 *
 * For somebody who registers now. An account from another system goes through
 * `insertImportedAccount`, which keeps its join date and stays quiet.
 *
 * @throws {HTTPException} 409 when the address, another spelling of it or the
 * name is taken, also by a sign-up at the same moment.
 */
export const signUp = async (
  {
    inTransaction,
    email: typedEmail,
    emailVerified: emailVerifiedByCaller,
    language,
    name,
    newsletter,
    hashedPassword,
  }: {
    email: string;
    emailVerified?: boolean;
    hashedPassword: string | undefined;
    inTransaction?: (
      tx: AccountDatabase,
      user: { id: number },
    ) => Promise<void>;
    /** A language code; kept only when the install has that language. */
    language?: string;
    name: string;
    newsletter?: boolean;
  },
  c: Context,
) => {
  const data = await c.get("db").transaction(async tx => {
    await lockSignUps(tx);

    const defaults = await getDefaultData(c, tx);
    const [knownLanguage] = language
      ? await tx
          .select({ code: core_languages.code })
          .from(core_languages)
          .where(eq(core_languages.code, language))
          .limit(1)
      : [];
    // Without an email adapter there is nothing to send a newsletter with.
    const optedIn = Boolean(c.get("core").email?.adapter && newsletter);
    const result = await insertAccount(tx, {
      email: canonicalizeEmail(typedEmail),
      name,
      nameCode: removeSpecialCharacters(name),
      newsletter: optedIn,
      ...(optedIn ? { newsletterConsentAt: new Date() } : {}),
      password: hashedPassword,
      avatarColor: generateAvatarColor(name),
      roleId: defaults.roleId,
      emailVerified: emailVerifiedByCaller ?? defaults.emailVerified,
      ipAddress: c.get("ipAddress"),
      // Otherwise the column default: the default language.
      ...(knownLanguage ? { language: knownLanguage.code } : {}),
    });
    if ("taken" in result) {
      throw new HTTPException(409, {
        message:
          result.taken.kind === "email"
            ? "Email already exists"
            : "Name already exists",
      });
    }
    await inTransaction?.(tx, result.account);

    return result.account;
  });

  const { mfaRotationState: _state, password: _, ...user } = data;

  await c.get("events").emit(userCreatedEvent, {
    userId: data.id,
    email: data.email,
    name: data.name,
    emailVerified: data.emailVerified,
  });

  return user;
};
