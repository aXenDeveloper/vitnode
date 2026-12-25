import { createHmac } from "node:crypto";

const PERIOD_MS = 30_000;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const bytesOf = (base32: string): Buffer => {
  const bits = [...base32.toUpperCase().replaceAll(/[^A-Z2-7]/g, "")]
    .map(letter => ALPHABET.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");

  return Buffer.from(
    (bits.match(/.{8}/g) ?? []).map(byte => Number.parseInt(byte, 2)),
  );
};

/**
 * The app on a member's phone (RFC 6238), written apart from the product's own
 * code so both have to agree with the standard.
 */
export class Authenticator {
  readonly #key: Buffer;
  #used = 0;

  /** `key` is what the setup screen shows for typing by hand. */
  constructor(key: string) {
    this.#key = bytesOf(key);
    if (this.#key.length < 16) throw new Error("Not an authenticator key.");
  }

  /**
   * A code that was not given out before, because a site takes each one once.
   * The second call within 30 seconds returns the coming code, which a site
   * accepts for clock drift. A third one would have to wait.
   */
  code(): string {
    const now = Math.floor(Date.now() / PERIOD_MS);
    const step = Math.max(now, this.#used + 1);
    if (step > now + 1) {
      throw new Error("Only two codes can be used within 30 seconds.");
    }
    this.#used = step;

    return this.#at(step);
  }

  /** Six digits that are wrong now and stay wrong for the next minutes. */
  wrongCode(): string {
    const now = Math.floor(Date.now() / PERIOD_MS);
    const near = Array.from({ length: 9 }, (_, index) =>
      this.#at(now - 2 + index),
    );

    return (
      ["000000", "111111", "222222", "333333", "444444"].find(
        code => !near.includes(code),
      ) ?? "555555"
    );
  }

  #at(step: number): string {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const digest = createHmac("sha1", this.#key).update(counter).digest();
    const offset = (digest.at(-1) ?? 0) & 0xf;
    const value = digest.readUInt32BE(offset) & 0x7fffffff;

    return String(value % 1_000_000).padStart(6, "0");
  }
}
