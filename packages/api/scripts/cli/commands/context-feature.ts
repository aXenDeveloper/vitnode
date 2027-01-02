import type { CommandContext, OutputOptions } from "../context";

import { EXIT_CODE } from "../errors";
import { featureContext } from "../feature/catalog";
import { featurePlugins } from "../feature/plugins";

interface FeatureOptions extends OutputOptions {
  compact?: boolean;
  feature?: boolean | string;
  flags?: string[];
  json?: boolean;
}

interface Issue {
  code: string;
  message: string;
}

// Share the CLI result collector when available. Standalone feature lookups
// use the same envelope on versions without the general context command.
type FeatureCommandContext = CommandContext & {
  result?: {
    error: (issue: Issue) => void;
    set: (data: unknown) => void;
  };
};

type FeatureData = ReturnType<typeof featureContext>;

const render = (ui: CommandContext["ui"], data: FeatureData) => {
  const { candidates, checked } = data.plugins;
  ui.header(`Feature context - ${data.feature}`);
  const names = candidates.join(", ") || "none";
  ui.line(`Plugin name matches (${checked} checked): ${names}`);
  if (candidates.length > 0) {
    ui.note("Check plugin registration and behavior before reusing a match.");
  }

  ui.section("VitNode capabilities");
  for (const item of data.capabilities) {
    ui.line(`${item.id} - ${item.use}`);
    if ("api" in item) ui.line(`  API: ${item.api}`);
    if ("ui" in item) ui.line(`  UI: ${item.ui}`);
    ui.note(item.docs);
  }

  ui.section("Your plugin");
  ui.line(data.pluginOwns);
  ui.note("Example preview inside a plugin folder");
  ui.line(data.example);
};

export const runFeatureCommand = async (
  { cwd, result, ui }: FeatureCommandContext,
  { compact, feature, flags, json }: FeatureOptions,
): Promise<number> => {
  let data: FeatureData | null = null;
  const errors: Issue[] = [];
  let exitCode: number = EXIT_CODE.ok;
  if (typeof feature !== "string" || feature.trim() === "") {
    errors.push({
      code: "usage.missing_feature",
      message:
        'Describe a feature, e.g. vitnode context --feature "classified ads".',
    });
    exitCode = EXIT_CODE.usage;
  } else {
    try {
      data = featureContext(feature, featurePlugins(cwd), flags);
    } catch {
      errors.push({
        code: "project.plugins_unreadable",
        message:
          "Could not read the plugins. Check workspace paths and package manifests.",
      });
      exitCode = EXIT_CODE.failure;
    }
  }

  const brief =
    compact && data
      ? {
          capabilities: data.capabilities.map(item => item.id),
          example: data.example,
          feature: data.feature,
          pluginOwns: data.pluginOwns,
          plugins: data.plugins.candidates.slice(0, 5),
          totalMatches: data.plugins.candidates.length,
        }
      : null;

  result?.set(brief ?? data);
  for (const issue of errors) result?.error(issue);
  if (json && !result) {
    ui.line(
      JSON.stringify({
        schemaVersion: 1,
        command: "context",
        ok: exitCode === EXIT_CODE.ok,
        data: brief ?? data,
        warnings: [],
        errors,
      }),
    );
  } else if (!json) {
    if (brief) ui.line(JSON.stringify(brief));
    else if (data) render(ui, data);
    for (const issue of errors) ui.error(issue.message);
  }

  return Promise.resolve(exitCode);
};
