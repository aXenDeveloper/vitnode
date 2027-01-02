import { createHash } from "node:crypto";

import type { VitNodeApiConfig } from "@/vitnode.config";

import { core_setup_records } from "@/database/setup";

/** What identifies one item of the file: its plugin, kind, parents and name. */
export type SetupKey = readonly (null | number | string)[];

const hashOf = (key: SetupKey): string =>
  createHash("sha256")
    .update(
      JSON.stringify(
        key.map(part =>
          typeof part === "string" ? part.trim().toLowerCase() : part,
        ),
      ),
    )
    .digest("hex");

/**
 * What earlier runs wrote, so each item of the file is written once. From then
 * on it belongs to the site: renamed, edited, moved or deleted, it stays so.
 */
export class SetupLedger {
  constructor(
    records: readonly { key: string; targetId: number }[],
    save: (record: { key: string; targetId: number }) => Promise<void>,
  ) {
    this.ids = new Map(records.map(({ key, targetId }) => [key, targetId]));
    this.isLaterRun = records.length > 0;
    this.save = save;
  }

  private readonly ids: Map<string, number>;
  /** Whether an earlier run wrote to this site. */
  readonly isLaterRun: boolean;
  private readonly save: (record: {
    key: string;
    targetId: number;
  }) => Promise<void>;

  static async open(db: VitNodeApiConfig["dbProvider"]): Promise<SetupLedger> {
    const records = await db
      .select({
        key: core_setup_records.key,
        targetId: core_setup_records.targetId,
      })
      .from(core_setup_records);

    return new SetupLedger(records, async record => {
      await db.insert(core_setup_records).values(record).onConflictDoNothing();
    });
  }

  /** The id the item had when it was written, or `undefined` for a new item. */
  idOf(key: SetupKey): number | undefined {
    return this.ids.get(hashOf(key));
  }

  async remember(key: SetupKey, targetId: number): Promise<void> {
    const hash = hashOf(key);
    if (this.ids.has(hash)) return;
    this.ids.set(hash, targetId);
    await this.save({ key: hash, targetId });
  }
}
