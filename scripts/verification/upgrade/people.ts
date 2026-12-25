import { createHmac } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import type { MailSink } from "../sites/mail-sink.ts";

import { VerificationError } from "../errors.ts";
import { CORE, Visitor } from "./client.ts";

/** Everybody on the customer's site, by what they may do. */
export const PEOPLE = {
  admin: "Harbourmaster",
  crew: "Mara",
  member: "Nils",
  moderator: "Odile",
} as const;

export type Role = keyof typeof PEOPLE;
export const ROLES = Object.keys(PEOPLE) as Role[];

/** Somebody who only arrives after the upgrade. */
export const NEWCOMER = "Petra";

const emailOf = (name: string): string => `${name.toLowerCase()}@members.test`;
const passwordOf = (name: string): string => `Synthetic-${name}-1!`;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_MS = 30_000;

/** The code an authenticator app shows at `step` (RFC 6238). */
const totpCode = (secret: string, step: number): string => {
  const bits = [...secret]
    .map(letter => BASE32.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map(byte => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", key).update(counter).digest();
  const value = hash.readUInt32BE((hash.at(-1) ?? 0) & 15) & 0x7f_ff_ff_ff;

  return String(value % 1_000_000).padStart(6, "0");
};

/** The administrator's phone and the recovery codes they printed. */
export class Authenticator {
  readonly #recovery: string[];
  readonly #secret: string;
  #step: number;

  constructor(secret: string, recovery: string[], step: number) {
    this.#secret = secret;
    this.#recovery = [...recovery];
    this.#step = step;
  }

  /** Never one that was used before: the site takes each of them once. */
  next(): string {
    const step = Math.floor(Date.now() / TOTP_STEP_MS);
    if (step > this.#step) {
      this.#step = step;

      return totpCode(this.#secret, step);
    }
    const code = this.#recovery.shift();
    if (code === undefined) throw new Error("No recovery codes left.");

    return code;
  }
}

/** Creates an account, following the link in the email when there is one. */
export const register = async (
  origin: string,
  name: string,
  mail: { owner: string; sink: MailSink },
): Promise<number> => {
  const visitor = new Visitor(origin, name);
  const email = emailOf(name);
  const { emailVerified, id } = await visitor.post<{
    emailVerified: boolean;
    id: number;
  }>(`${CORE}/users/sign_up`, {
    email,
    name,
    password: passwordOf(name),
  });
  if (emailVerified) return id;

  const deadline = Date.now() + 20_000;
  for (;;) {
    const link = mail.sink
      .messages(mail.owner)
      .filter(({ to }) => to.some(address => address.includes(email)))
      .flatMap(({ html }) => [...html.matchAll(/href="([^"]+token[^"]+)"/g)])
      .at(-1)?.[1];
    if (link !== undefined) {
      const { searchParams } = new URL(link.replaceAll("&amp;", "&"));
      await visitor.post(
        `${CORE}/users/verify-email`,
        Object.fromEntries(searchParams),
      );

      return id;
    }
    if (Date.now() > deadline) {
      throw new VerificationError(
        "command-failed",
        `${name} never got a confirmation email.`,
      );
    }
    await sleep(50);
  }
};

/** Signs in with the password the person chose, and a code when asked. */
export const signIn = async (
  origin: string,
  name: string,
  { panel = false, phone }: { panel?: boolean; phone?: Authenticator } = {},
): Promise<Visitor> => {
  const visitor = new Visitor(origin, name);
  // The control panel has a session of its own, next to the site's.
  for (const isAdmin of panel ? [false, true] : [false]) {
    await openSession(visitor, name, isAdmin, phone);
  }

  return visitor;
};

export const openSession = async (
  visitor: Visitor,
  name: string,
  isAdmin: boolean,
  phone?: Authenticator,
): Promise<void> => {
  const path = `${CORE}/users/sign_in`;
  const { json, status } = await visitor.request(path, {
    body: {
      email: emailOf(name),
      password: passwordOf(name),
      ...(isAdmin ? { isAdmin } : {}),
    },
    method: "POST",
  });
  const answer = json as null | { challengeToken?: string; error?: string };
  if (status === 401 && answer?.challengeToken && phone !== undefined) {
    await visitor.post(`${path}/mfa`, {
      challengeToken: answer.challengeToken,
      code: phone.next(),
    });

    return;
  }
  if (status !== 201) {
    throw new VerificationError(
      "command-failed",
      `${name} could not sign in: ${String(status)} ${answer?.error ?? ""}`,
    );
  }
};

/** Two-factor sign-in, which this release may ask of every administrator. */
export const enableTwoFactor = async (
  admin: Visitor,
  secrets: string[],
): Promise<Authenticator> => {
  const { secret } = await admin.post<{ secret: string }>(
    `${CORE}/users/mfa/totp/setup`,
    { password: passwordOf(PEOPLE.admin) },
  );
  const step = Math.floor(Date.now() / TOTP_STEP_MS);
  const { recoveryCodes } = await admin.post<{ recoveryCodes: string[] }>(
    `${CORE}/users/mfa/totp/enable`,
    { code: totpCode(secret, step) },
  );
  secrets.push(secret, ...recoveryCodes);

  return new Authenticator(secret, recoveryCodes, step);
};
