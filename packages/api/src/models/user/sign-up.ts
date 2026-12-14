import type { Context } from "hono";

import { and, count, eq, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_languages } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { userCreatedEvent } from "@/events/users";
import { canonicalizeEmail } from "@/lib/email-canonical";
import { removeSpecialCharacters } from "@/lib/special-characters";
import { emailAliases, matchesEmail } from "@/lib/user-email-lookup";
import { generateAvatarColor } from "@/modules/users/lib/avatar-color";

type SignUpDatabase = Omit<Context["var"]["db"], "$client">;

const SIGN_UP_LOCK_KEY = "core_users:sign_up";

const getDefaultData = async (
  c: Context,
  db: SignUpDatabase,
): Promise<{
  emailVerified: boolean;
  roleId: number;
}> => {
  const [countUsers] = await db.select({ count: count() }).from(core_users);

  // If no users, return root group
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
    inTransaction?: (tx: SignUpDatabase, user: { id: number }) => Promise<void>;
    /** A language code; kept only when the install has that language. */
    language?: string;
    name: string;
    newsletter?: boolean;
  },
  c: Context,
) => {
  const convertToNameSEO = removeSpecialCharacters(name);
  const email = canonicalizeEmail(typedEmail);
  const takenAddresses = new Set(emailAliases(typedEmail));
  const checkIfUserExist = await c
    .get("db")
    .select({
      email: core_users.email,
      name_code: core_users.nameCode,
    })
    .from(core_users)
    .where(
      or(matchesEmail(typedEmail), eq(core_users.nameCode, convertToNameSEO)),
    );

  const findEmail = checkIfUserExist.find(user =>
    takenAddresses.has(user.email),
  );
  if (findEmail) {
    throw new HTTPException(409, {
      message: "Email already exists",
    });
  }
  const findName = checkIfUserExist.find(
    user => user.name_code === convertToNameSEO,
  );
  if (findName) {
    throw new HTTPException(409, {
      message: "Name already exists",
    });
  }

  const data = await c.get("db").transaction(async tx => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${SIGN_UP_LOCK_KEY}))`,
    );

    const defaults = await getDefaultData(c, tx);
    const [knownLanguage] = language
      ? await tx
          .select({ code: core_languages.code })
          .from(core_languages)
          .where(eq(core_languages.code, language))
          .limit(1)
      : [];
    const [inserted] = await tx
      .insert(core_users)
      .values({
        email,
        name,
        nameCode: convertToNameSEO,
        // Without an email adapter there is nothing to send a newsletter with.
        newsletter: c.get("core").email?.adapter ? newsletter : false,
        password: hashedPassword,
        avatarColor: generateAvatarColor(name),
        roleId: defaults.roleId,
        emailVerified: emailVerifiedByCaller ?? defaults.emailVerified,
        ipAddress: c.get("ipAddress"),
        // Otherwise the column default: the default language.
        ...(knownLanguage ? { language: knownLanguage.code } : {}),
      })
      .returning();
    if (inserted && inTransaction) await inTransaction(tx, inserted);

    return inserted;
  });

  const { password: _, ...user } = data;

  await c.get("events").emit(userCreatedEvent, {
    userId: data.id,
    email: data.email,
    name: data.name,
    emailVerified: data.emailVerified,
  });

  return user;
};
