/**
 * Isolate-local locks and rate limits cannot evict a live window to make
 * space for a new key. Check expiry on reads and collect a bounded slice on
 * each insertion instead of scheduling timers or scanning the whole store.
 *
 * @internal
 */
export class WindowStore<T extends { expiresAt: null | number }> {
  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
  }

  private cursor?: MapIterator<[string, T]>;
  private readonly entries = new Map<string, T>();
  private keyChars = 0;
  private readonly maxEntries: number;

  delete(key: string): boolean {
    if (!this.entries.delete(key)) return false;
    this.keyChars -= key.length;

    return true;
  }

  get(key: string, now: number): T | undefined {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= now) {
      this.delete(key);

      return undefined;
    }

    return entry;
  }

  /** Refuse new keys under pressure. Updates to existing windows always fit. */
  set(key: string, entry: T, now: number): boolean {
    this.cursor ??= this.entries.entries();
    for (let i = 0; i < 8; i++) {
      const next = this.cursor.next();
      if (next.done) {
        this.cursor = undefined;
        break;
      }
      const [candidate, { expiresAt }] = next.value;
      if (expiresAt !== null && expiresAt <= now) this.delete(candidate);
    }

    if (!this.entries.has(key)) {
      if (
        this.entries.size >= this.maxEntries ||
        this.keyChars + key.length > 1024 * 1024
      ) {
        return false;
      }
      this.keyChars += key.length;
    }
    this.entries.set(key, entry);

    return true;
  }
}
