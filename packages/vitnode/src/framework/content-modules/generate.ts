import { toSingleQuotedLiteral } from "../plugin-routes/resolve.js";

export interface ResolvedContentModule {
  pluginId: string;
  specifier: string;
}

const alias = (index: number): string => `contentModule${index}`;

/** The part of `src/generated/api-config.gen.ts` that `contentModules` needs. */
export interface ContentModulesSection {
  /** `contentModules` itself. */
  declaration: string;
  /** One `import * as` line per module, or an empty string. */
  imports: string;
}

/**
 * `contentModules`: one import per configured plugin whose `content` module
 * this build resolved, loaded and checked against the app's page routes,
 * sorted by plugin id so the same plugins give the same bytes.
 */
export const contentModulesSection = (
  modules: readonly ResolvedContentModule[],
): ContentModulesSection => {
  const sorted = [...modules].sort((a, b) =>
    a.pluginId === b.pluginId ? 0 : a.pluginId < b.pluginId ? -1 : 1,
  );

  return {
    declaration: `export const contentModules: Readonly<Record<string, unknown>> = {
${sorted
  .map(
    (module, index) =>
      `  ${toSingleQuotedLiteral(module.pluginId)}: ${alias(index)},\n`,
  )
  .join("")}}
`,
    imports: sorted
      .map(
        (module, index) =>
          `import * as ${alias(index)} from ${toSingleQuotedLiteral(module.specifier)}\n`,
      )
      .join(""),
  };
};
