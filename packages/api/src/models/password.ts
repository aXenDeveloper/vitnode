import crypto from "node:crypto";

/** Bytes of salt per password. Stored hex-encoded, so 32 characters. */
const SALT_BYTES = 16;

/** Length of the derived key, in bytes. */
const KEY_BYTES = 64;

// Keep the memory footprint at 16 MiB per derivation on Workers. Only
// known profiles can select costs, never arbitrary values from a row.
const PROFILE = "scrypt$v=1$N=16384,r=8,p=5$";
const DUMMY_HASH =
  PROFILE + "0".repeat(SALT_BYTES * 2) + ":" + "0".repeat(KEY_BYTES * 2);

const scrypt = async (password: string, salt: string, p = 5): Promise<Buffer> =>
  await new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      KEY_BYTES,
      { N: 16384, r: 8, p },
      (err, derivedKey) => {
        if (err) {
          reject(err);

          return;
        }

        resolve(derivedKey);
      },
    );
  });

export class PasswordModel {
  async encryptPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
    const derivedKey = await scrypt(password, salt);

    return `${PROFILE}${salt}:${derivedKey.toString("hex")}`;
  }

  needsUpgrade(hash: string): boolean {
    return !hash.startsWith(PROFILE);
  }

  /**
   * Burns one password derivation and returns `false`.
   *
   * Sign-in used to answer "no such email" without hashing anything, so an
   * unknown address came back in about a millisecond and a known one took as
   * long as scrypt does. That difference is measurable over the network, which
   * turns the sign-in endpoint into an oracle for *which addresses hold
   * accounts* - the list every credential-stuffing run wants first.
   *
   * Calling this on the not-found path spends the same work, so both answers
   * take the same time and say the same thing.
   */
  async verifyDummyPassword(password: string): Promise<boolean> {
    return await this.verifyPassword(password, DUMMY_HASH);
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    const legacy = !hash.startsWith(PROFILE);
    const encoded = legacy ? hash : hash.slice(PROFILE.length);
    if (!/^(?:[a-f0-9]{16}|[a-f0-9]{32}):[a-f0-9]{128}$/.test(encoded))
      return false;
    const [salt, key] = encoded.split(":");
    if (!legacy && salt.length !== SALT_BYTES * 2) return false;
    const derivedKey = await scrypt(password, salt, legacy ? 1 : 5);
    const valid = crypto.timingSafeEqual(Buffer.from(key, "hex"), derivedKey);
    // Keep an incorrect legacy password comparable to an unknown account.
    if (legacy && !valid) await scrypt(password, salt, 4);
    return valid;
  }
}

export class ForgotPasswordTokenModel {
  generateResetToken() {
    return crypto.randomBytes(32).toString("base64url");
  }

  hashResetToken(token: string) {
    return crypto.createHash("sha256").update(token).digest("hex");
  }
}
