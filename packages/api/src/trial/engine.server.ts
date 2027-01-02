import type { VitNodeApiConfig } from "@/vitnode.config";

import { registeredFeatures } from "@/features/registry";
import { prepareApiPlugins } from "@/lib/api-plugins";
import { closeDatabase } from "@/lib/close-database";

import type { TrialMailbox } from "./api.server";
import type { TrialLine, TrialResult } from "./findings";

import { tryAccounts } from "./accounts.server";
import { createTrialApi, isolatedConfig } from "./api.server";
import { ContentTrial, publicContentOf, tryContent } from "./content.server";
import {
  databaseAddressOf,
  isLocalDatabase,
  openTrialDatabase,
} from "./database.server";
import { tryFeatures } from "./features.server";
import { TrialFindings, TrialSkipped } from "./findings";
import { countSite } from "./inventory.server";
import { readRoles, tryModerators } from "./moderators.server";
import { closeNetwork } from "./network.server";
import { TrialPeople } from "./people.server";

/** How many members the parts after the accounts have in turn. */
const FIRST_MEMBERS = 8;

export interface TrialOptions {
  /** Also write to a database on another computer. */
  allowRemoteDatabase: boolean;
  config: VitNodeApiConfig;
  /** Ends the trial early. What it wrote is undone all the same. */
  signal: AbortSignal;
}

const isLine = (line: null | TrialLine): line is TrialLine => line !== null;

/**
 * Tries what the app has, as members who exist for this run only: through its
 * own API in this process, in one database transaction that is always undone.
 * It cuts the process off the network, so run it in one of its own.
 *
 * @throws {TrialSkipped} When the app can't be tried without touching anything else.
 */
export const runTrial = async ({
  allowRemoteDatabase,
  config,
  signal,
}: TrialOptions): Promise<TrialResult> => {
  const address = databaseAddressOf(config.dbProvider);
  if (address === null) {
    throw new TrialSkipped("the database driver of this app is not supported");
  }
  if (!isLocalDatabase(address) && !allowRemoteDatabase) {
    throw new TrialSkipped(
      `the database is on ${address.host}. Add --allow-remote-database when it is a copy for development`,
    );
  }

  const relations = config.dbProvider._.relations;
  // The trial has a connection of its own. Nothing may use the app's.
  await closeDatabase(config.dbProvider);
  const { db, rollback } = await openTrialDatabase(address, relations);
  const undo = () => {
    // Reported below, where the trial waits for the same rollback.
    rollback().catch(() => undefined);
  };
  signal.addEventListener("abort", undo);

  try {
    closeNetwork();
    const mailbox: TrialMailbox = new Map();
    const isolated = isolatedConfig(config, { dbProvider: db, mailbox });
    const api = createTrialApi(isolated);
    const findings = new TrialFindings();
    const people = new TrialPeople({ api, config: isolated, mailbox });

    const types = publicContentOf(prepareApiPlugins(config).plugins);
    const { features: declared, timeZone } = registeredFeatures();
    // Before the trial adds rows of its own.
    const inventory = await countSite(db, { features: declared, types });

    const [accounts] = await Promise.all([
      findings.part("accounts", async () =>
        tryAccounts({ config: isolated, findings, people }),
      ),
      // Hashing a password takes a while, so the members of what follows sign
      // up meanwhile. Whoever needs one reports it when none can.
      people.take(FIRST_MEMBERS).catch(() => []),
    ]);
    const trial = new ContentTrial({
      config: isolated,
      findings,
      people,
      types,
    });
    const content = await tryContent({ findings, trial, types });
    const roles = await readRoles(isolated.dbProvider);
    const moderators = await tryModerators({
      content: trial,
      findings,
      people,
      roles,
      types,
    });
    const features = await tryFeatures({
      features: declared,
      findings,
      people,
      roles,
      timeZone,
    });
    await api.settle();
    signal.throwIfAborted();
    await rollback();

    return {
      inventory,
      lines: [accounts, ...content, ...moderators, ...features].filter(isLine),
      problems: findings.problems,
    };
  } finally {
    signal.removeEventListener("abort", undo);
    await rollback();
  }
};
