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

/** bcrypt ignores everything after this many bytes of a password. */
const BCRYPT_MAX_BYTES = 72;

// A complete bcrypt value with cost 10 or 11, checked before any work is spent
// on it. Cost 12 takes about twice as long as `DUMMY_HASH`, so a slow refusal
// would tell a registered address from an unknown one.
const BCRYPT_HASH =
  /^\$2[aby]\$1[01]\$[./A-Za-z0-9]{21}[.Oeu][./A-Za-z0-9]{30}[.CGKOSWaeimquy26]$/;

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

const verifyBcrypt = async (
  password: string,
  hash: string,
): Promise<boolean> => {
  // Imported on first use: most installs never store a bcrypt hash.
  const { compare } = await import("bcryptjs");
  const valid = await compare(password, hash);
  // Cost 10 is cheaper than the current profile. Keep an incorrect password
  // comparable to an unknown account.
  if (!valid && hash.startsWith("10", 4)) await scrypt(password, hash, 2);

  return valid;
};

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

  /**
   * Checks a password against a stored hash without writing anything. Reads
   * scrypt, and imported bcrypt (`$2a$`, `$2b$`, `$2y$`) with cost 10 or 11.
   *
   * With a bcrypt hash, an empty password, one with a NUL or one over 72 UTF-8
   * bytes is refused: bcrypt drops the rest, so a match would not prove the
   * whole password that sign-in then saves under scrypt.
   *
   * A stored value or password it cannot check costs the same as a wrong one.
   */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    if (BCRYPT_HASH.test(hash)) {
      if (
        !password ||
        password.includes("\0") ||
        Buffer.byteLength(password) > BCRYPT_MAX_BYTES
      )
        return await this.verifyDummyPassword(password);

      return await verifyBcrypt(password, hash);
    }

    const legacy = !hash.startsWith(PROFILE);
    const encoded = legacy ? hash : hash.slice(PROFILE.length);
    if (!/^(?:[a-f0-9]{16}|[a-f0-9]{32}):[a-f0-9]{128}$/.test(encoded))
      return await this.verifyDummyPassword(password);
    const [salt, key] = encoded.split(":");
    if (!legacy && salt.length !== SALT_BYTES * 2)
      return await this.verifyDummyPassword(password);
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
