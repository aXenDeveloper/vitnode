import { scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";

import { ForgotPasswordTokenModel, PasswordModel } from "./password";

describe("PasswordModel", () => {
  const passwords = new PasswordModel();

  it("verifies a password against its own hash", async () => {
    const hash = await passwords.encryptPassword("Test123!");

    await expect(passwords.verifyPassword("Test123!", hash)).resolves.toBe(
      true,
    );
  });

  it("refuses a different password", async () => {
    const hash = await passwords.encryptPassword("Test123!");

    await expect(passwords.verifyPassword("Test123?", hash)).resolves.toBe(
      false,
    );
  });

  it("salts each hash, so the same password hashes differently", async () => {
    const [a, b] = await Promise.all([
      passwords.encryptPassword("Test123!"),
      passwords.encryptPassword("Test123!"),
    ]);

    expect(a).not.toBe(b);
  });

  it("uses a 16-byte salt", async () => {
    const [salt] = (await passwords.encryptPassword("Test123!")).split(":");

    expect(salt.split("$").at(-1)).toHaveLength(32);
  });

  it("still verifies hashes written with the previous 8-byte salt", async () => {
    // The salt is read back out of the stored string, so widening it applies to
    // new hashes only - every existing row has to keep working, or the change
    // locks out every account on the install.
    const salt = "ab".repeat(8);
    const key = scryptSync("Test123!", salt, 64).toString("hex");

    await expect(
      passwords.verifyPassword("Test123!", `${salt}:${key}`),
    ).resolves.toBe(true);
    await expect(
      passwords.verifyPassword("Test123?", `${salt}:${key}`),
    ).resolves.toBe(false);
  });

  describe("a malformed stored hash", () => {
    // These used to throw out of the promise executor and reach the client as a
    // 500 rather than as a refused sign-in.
    it.each([["no-colon"], [""], [":"], ["salt:"], [":key"]])(
      "%s is refused rather than thrown",
      async hash => {
        await expect(passwords.verifyPassword("Test123!", hash)).resolves.toBe(
          false,
        );
      },
    );

    it("is refused when the key is the wrong length", async () => {
      await expect(
        passwords.verifyPassword("Test123!", `${"ab".repeat(16)}:00ff`),
      ).resolves.toBe(false);
    });
  });

  it("keeps every byte of a long passphrase under scrypt", async () => {
    const passphrase = "zażółć gęślą jaźń ".repeat(5);
    const hash = await passwords.encryptPassword(passphrase);

    await expect(passwords.verifyPassword(passphrase, hash)).resolves.toBe(
      true,
    );
    await expect(
      passwords.verifyPassword(`${passphrase}!`, hash),
    ).resolves.toBe(false);
  });

  // Made with PHP 8.4 `password_hash()` and `crypt()` unless noted, never with
  // the library that checks them.
  describe("an imported bcrypt hash", () => {
    const ASCII = "Synthetic-Pass1!";
    const POLISH = "Zażółć gęślą jaźń 🙂 #€";
    const ASCII_COST_10 =
      "$2y$10$Ul/VuC3fVoK0lJC5mkBhC.GvSy3bvaE.vlfdtRhiksvllZhffSJfi";
    const ASCII_73_BYTES =
      "$2y$10$1VxPdLcaRSxwr77pWHco2OLiUNKH24g/uMDo9RGtg0brfzW3fNt4m";
    const MULTIBYTE_72_BYTES =
      "$2y$10$bZ6hKrCXYNQdu4oDWaAx/.V2OnAPNUyEAFsyZQoh2Cu9aBHPaIanu";

    it.each([
      ["$2y$ cost 10", ASCII, ASCII_COST_10],
      [
        "$2y$ cost 11",
        ASCII,
        "$2y$11$r1/NTPYLNgBK1pdx2Eceme8ahrn7JXJSuY9jJ/o0OLgvb4d7mbMRu",
      ],
      [
        "$2y$ with Polish text and symbols",
        POLISH,
        "$2y$10$pxHnkeId5Q4CHeXD8w.M1OrR5jT/5OuKQfcxS0f1mDWEnXSVt2xcG",
      ],
      [
        "$2b$",
        POLISH,
        "$2b$10$NQURABj370J86jOmxs9pWe7Cwyc.OesjqH.JIYVC5YI2TRgqsgww2",
      ],
      [
        "$2a$",
        POLISH,
        "$2a$10$uTF5KyLmLRvkLhyOeuvSheIFdoYKbbrsY3BbvbK.zSHhvIWIsfxJa",
      ],
      [
        "surrounding spaces",
        "  padded  ",
        "$2y$10$t0jJUE3VFFa3.1f2EJ/9veZT.QjR6CpKHSMlGm3nJN8ckUe8MarhS",
      ],
      ["72 bytes of multibyte text", "ą".repeat(36), MULTIBYTE_72_BYTES],
    ])("verifies %s and asks for an upgrade", async (_, password, hash) => {
      await expect(passwords.verifyPassword(password, hash)).resolves.toBe(
        true,
      );
      await expect(
        passwords.verifyPassword(password.slice(1), hash),
      ).resolves.toBe(false);
      expect(passwords.needsUpgrade(hash)).toBe(true);
    });

    // bcrypt itself matches each of these pairs, so only the policy refuses.
    it.each([
      ["73 bytes", "a".repeat(73), ASCII_73_BYTES],
      ["73 bytes ending mid-word", `${"ą".repeat(36)}x`, MULTIBYTE_72_BYTES],
      [
        "an empty password",
        "",
        "$2y$10$2o17fROV41t1topqdvfm3uwnHjMaI6tp6CyIjWDQ3r7LUZThz1Wuy",
      ],
      [
        // PHP refuses to hash a NUL, so this one comes from bcryptjs.
        "a NUL character",
        "Synthetic\0Pass1!",
        "$2b$10$wOyH0w0GlzAVRyOrYMQzO.VgXqPkGMI/DQSlau.8OZ6Zzta2WxBTq",
      ],
      [
        "cost 9",
        ASCII,
        "$2y$09$wnstlTgcx86qNQ0YXu8Nw.g99t1dCGKNOeX36bt3JUGnxSZvRa/Z6",
      ],
      [
        "cost 12",
        ASCII,
        "$2y$12$3q.i5cJ5o9I0yLsvlZ02h.IvM7l78bFCNAUpn75VIBHNasC/usNRy",
      ],
    ])("refuses %s", async (_, password, hash) => {
      await expect(passwords.verifyPassword(password, hash)).resolves.toBe(
        false,
      );
    });

    // Cost 31 would run for days if it ever reached bcrypt.
    it.each([
      ["cost 31", ASCII_COST_10.replace("$10$", "$31$")],
      ["a one-digit cost", ASCII_COST_10.replace("$10$", "$9$")],
      ["the $2x$ prefix", ASCII_COST_10.replace("$2y$", "$2x$")],
      ["the $2$ prefix", ASCII_COST_10.replace("$2y$", "$2$")],
      ["a truncated value", ASCII_COST_10.slice(0, -1)],
      ["a trailing line break", `${ASCII_COST_10}\n`],
      ["a character outside the alphabet", `${ASCII_COST_10.slice(0, -1)}!`],
      ["another algorithm", "$argon2id$v=19$m=65536,t=4,p=1$c2FsdA$aGFzaA"],
    ])("refuses %s without throwing", async (_, hash) => {
      await expect(passwords.verifyPassword(ASCII, hash)).resolves.toBe(false);
    });
  });

  describe("verifyDummyPassword", () => {
    it("always answers false", async () => {
      await expect(passwords.verifyDummyPassword("anything")).resolves.toBe(
        false,
      );
    });

    it("costs about as much as a real verification", async () => {
      // The point of the method: sign-in spends it on the "no such email" path
      // so that path cannot be told from "wrong password" by how long it took.
      const hash = await passwords.encryptPassword("Test123!");

      const timeOf = async (run: () => Promise<unknown>): Promise<number> => {
        const started = performance.now();
        await run();

        return performance.now() - started;
      };

      const real = await timeOf(
        async () => await passwords.verifyPassword("wrong", hash),
      );
      const dummy = await timeOf(
        async () => await passwords.verifyDummyPassword("wrong"),
      );

      // Deliberately loose - this asserts "the same order of magnitude of work",
      // which is what defeats the oracle, not a stopwatch reading.
      expect(dummy).toBeGreaterThan(real / 10);
    });
  });
});

describe("ForgotPasswordTokenModel", () => {
  const tokens = new ForgotPasswordTokenModel();

  it("generates a distinct token each time", () => {
    const generated = new Set(
      Array.from({ length: 50 }, () => tokens.generateResetToken()),
    );

    expect(generated.size).toBe(50);
  });

  it("generates a URL-safe token with 256 bits behind it", () => {
    const token = tokens.generateResetToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("hashes to a stable 64-character digest", () => {
    const digest = tokens.hashResetToken("a-token");

    expect(digest).toHaveLength(64);
    expect(tokens.hashResetToken("a-token")).toBe(digest);
  });

  it("does not hash to the token itself", () => {
    // What the reset row stores has to be useless to whoever reads the table.
    expect(tokens.hashResetToken("a-token")).not.toBe("a-token");
  });

  it("fits the token column, which is varchar(100)", () => {
    expect(
      tokens.hashResetToken(tokens.generateResetToken()).length,
    ).toBeLessThanOrEqual(100);
  });
});
