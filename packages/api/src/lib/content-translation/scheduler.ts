import { QueueDeferError } from "../queue";

const MINUTE = 60_000;
const MAX_PAUSE_MS = 60 * MINUTE;

// Admission is local to one app. The AI ledger still enforces the limit across
// processes and against other system actions. Wait before taking a job lease.
export class TranslationScheduler {
  private active = 0;
  private pausedUntil = 0;
  private refusals = 0;
  private readonly interactive = new Set<() => void>();
  private readonly background = new Set<() => void>();

  private async acquire(limit: number, manual: boolean) {
    if (this.active < limit) {
      this.active++;
      return;
    }
    const waiting = manual ? this.interactive : this.background;
    const defer = () =>
      new QueueDeferError(
        new Date(Date.now() + 1000),
        "Translation slots busy",
      );
    if (waiting.size >= 128) throw defer();
    await new Promise<void>((resolve, reject) => {
      const wake = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        waiting.delete(wake);
        reject(defer());
      }, 25_000);
      waiting.add(wake);
    });
  }

  /**
   * Starts no translation until the provider's quota allows calls again, and
   * returns when that is. Refusals in a row without an answer in between double
   * the pause, up to an hour: a used-up daily quota also asks for seconds.
   */
  pause(waitMs: number): Date {
    const now = Date.now();
    // A call that was already on its way is refused for the same reason.
    if (this.pausedUntil <= now) this.refusals++;
    const repeated =
      this.refusals > 1 ? MINUTE * 2 ** (this.refusals - 2) : 1000;
    this.pausedUntil = Math.max(
      this.pausedUntil,
      now + Math.min(Math.max(waitMs, repeated), MAX_PAUSE_MS),
    );

    return new Date(this.pausedUntil);
  }

  /** Starts no translation for `waitMs`: the site's own limit per minute is used up. */
  hold(waitMs: number): Date {
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + waitMs);

    return new Date(this.pausedUntil);
  }

  /** The provider answered a call, so its quota isn't used up. */
  answered(): void {
    this.refusals = 0;
  }

  /** @throws {QueueDeferError} While paused, or when no slot frees up in time. */
  async run(
    limit: number,
    manual: boolean,
    work: () => Promise<void>,
  ): Promise<void> {
    await this.acquire(limit, manual);
    try {
      if (this.pausedUntil > Date.now()) {
        throw new QueueDeferError(
          new Date(this.pausedUntil),
          "Waiting for the AI requests per minute limit",
        );
      }
      await work();
    } finally {
      const waiting = this.interactive.size
        ? this.interactive
        : this.background;
      const next = waiting.values().next().value;
      if (next) {
        waiting.delete(next);
        next();
      } else {
        this.active--;
      }
    }
  }
}

const schedulers = new WeakMap<object, TranslationScheduler>();

export const translationScheduler = (core: object): TranslationScheduler => {
  let scheduler = schedulers.get(core);
  if (!scheduler) {
    scheduler = new TranslationScheduler();
    schedulers.set(core, scheduler);
  }
  return scheduler;
};
