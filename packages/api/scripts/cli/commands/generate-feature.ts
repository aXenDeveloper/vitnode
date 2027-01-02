import { existsSync } from "node:fs";
import { join } from "node:path";

import type { CommandContext, OutputOptions } from "../context";

import { ConfigError, EXIT_CODE, UserError } from "../errors";
import { pluginParents } from "../feature/folders";
import {
  featurePageSource,
  featureServerSource,
} from "../generate/feature-templates";
import { formatPlan } from "../generate/format";
import { assertSegment } from "../generate/names";
import { applyPlan, GenerationPlan } from "../generate/plan";
import { printChanges } from "../ui/diff";

export interface GenerateFeatureOptions extends OutputOptions {
  name?: string;
  /** Into `plugins`, as a package that other sites can use. */
  plugin?: boolean;
}

/**
 * `vitnode g feature <name>` - a feature of the app itself, in two files under
 * `src/features/<name>`, or with `--plugin` under `plugins/<name>`.
 */
export const runGenerateFeatureCommand = async (
  { cwd, ui }: CommandContext,
  options: GenerateFeatureOptions,
): Promise<number> => {
  if (options.name === undefined) {
    throw new UserError("Name the feature, e.g. vitnode g feature ideas.");
  }
  const name = assertSegment(options.name, "feature name");
  if (!existsSync(join(cwd, "src", "vitnode.api.config.ts"))) {
    throw new ConfigError("There is no src/vitnode.api.config.ts here.", {
      hint: "Run it in the folder of an app that serves its own API. Anywhere else, make a plugin: bun create vitnode-app --plugin <name>.",
    });
  }
  const root = options.plugin === true ? pluginParents(cwd)[0] : cwd;
  const dir = `${options.plugin === true ? "plugins" : "src/features"}/${name}`;
  if (existsSync(join(root, dir))) {
    throw new UserError(
      `${dir} already exists. Edit it, or pick another name.`,
    );
  }

  const plan = new GenerationPlan(root);
  plan.create(
    `${dir}/server.ts`,
    featureServerSource(name),
    "tables, rules and actions",
  );
  plan.create(
    `${dir}/page.tsx`,
    featurePageSource(name),
    "the page; delete it for VitNode's own",
  );
  await formatPlan(plan, plan.changes());
  const changes = plan.changes();
  applyPlan(root, changes);
  printChanges(ui, changes, false);

  ui.line();
  ui.note("Replace the example with your own tables. Then, and after each");
  ui.note(`change to columns, run this; the page is at /${name}:`);
  ui.line(`  ${ui.colors.command("vitnode db:prepare")}`);
  if (options.plugin === true) {
    ui.note(`It also makes ${dir} a package that other sites can use.`);
  }
  ui.line();

  return EXIT_CODE.ok;
};
