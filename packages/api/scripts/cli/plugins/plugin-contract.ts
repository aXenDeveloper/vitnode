const pluginIdLabel = (value: unknown) =>
  typeof value === "string" ? value : "(invalid plugin id)";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Both plugin entry points use the generated manifest. Check even when the
 * workspace does not have a frontend loader. Older definitions can omit it.
 */
export const identityProblems = (
  definition: Record<string, unknown>,
  id: string,
  version: string | undefined,
  file: string,
): string[] => {
  const problems: string[] = [];
  if (definition.pluginId !== id) {
    problems.push(
      `${file}: pluginId is "${String(definition.pluginId)}" but the package is "${id}".`,
    );
  }
  const { manifest } = definition;
  if (isRecord(manifest)) {
    if (manifest.id !== id) {
      problems.push(
        `${file}: manifest.id must match the package name "${id}".`,
      );
    }
    if (version && manifest.version !== version) {
      problems.push(
        `${file}: manifest.version is ${JSON.stringify(manifest.version) ?? "missing"} but package.json declares "${version}".`,
      );
    }
  }
  if (problems.length > 0) {
    problems.push(
      "Use the manifest from this plugin's src/manifest.gen.ts and run vitnode build in its folder.",
    );
  }

  return problems;
};

/**
 * The plugin mounting an endpoint and the plugin its middleware sees must
 * agree. Inspect the built declarations without invoking route handlers.
 */
export const bindingProblems = (modules: unknown, id: string): string[] => {
  const problems: string[] = [];
  const parents = new Set<object>();

  const visit = (children: unknown, prefix: string): void => {
    if (!Array.isArray(children)) return;
    for (const child of children as unknown[]) {
      if (!isRecord(child)) continue;
      const path = `${prefix}/${String(child.name)}`;
      if (parents.has(child)) {
        problems.push(`Module ${path} mounts one of its parent modules.`);
        continue;
      }
      if (child.pluginId !== undefined && child.pluginId !== id) {
        problems.push(
          `Module ${path} belongs to "${pluginIdLabel(child.pluginId)}". Use buildModule from bindApiPlugin for "${id}".`,
        );
      }
      if (Array.isArray(child.routes)) {
        for (const entry of child.routes as unknown[]) {
          if (!isRecord(entry) || !isRecord(entry.route)) continue;
          if (entry.pluginId === undefined || entry.pluginId === id) continue;
          const { method, path: suffix } = entry.route;
          const endpoint = suffix === "/" ? path : path + String(suffix);
          problems.push(
            `${String(method).toUpperCase()} ${endpoint} belongs to "${pluginIdLabel(entry.pluginId)}". Use buildRoute from bindApiPlugin for "${id}".`,
          );
        }
      }
      parents.add(child);
      visit(child.modules, path);
      parents.delete(child);
    }
  };

  visit(modules, `/${id}`);

  return problems;
};
