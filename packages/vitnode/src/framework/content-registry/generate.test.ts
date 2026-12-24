import { describe, expect, it } from "vitest";

import { generateContentRegistrySource } from "./generate";

describe("generateContentRegistrySource", () => {
  it("writes an empty registry when no plugin registers content types", () => {
    const source = generateContentRegistrySource([]);

    expect(source).toContain(
      "export const pluginContentTypes: ContentFrontendPluginSource[] = []",
    );
    // No plugin alias: a stray one would be an unused binding in an app's
    // `src/`.
    expect(source).not.toContain("import { adminContent as");
  });

  /**
   * `/admin/content` reads the registry either way, so the empty file builds
   * and registers an empty one.
   */
  it("builds and registers the registry in the empty case too", () => {
    const source = generateContentRegistrySource([]);

    expect(source).toContain(
      "import { buildContentFrontendRegistry, setContentFrontendRegistry } from '@vitnode/core/content'",
    );
    expect(source).toContain(
      "export const contentRegistry = buildContentFrontendRegistry(pluginContentTypes)",
    );
    expect(source).toContain("setContentFrontendRegistry(contentRegistry)");
  });

  it("registers the registry it derived, in order", () => {
    const source = generateContentRegistrySource([
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
    ]);

    expect(source).toContain("export const pluginContentTypes = [");
    expect(source.indexOf("export const pluginContentTypes")).toBeLessThan(
      source.indexOf("export const contentRegistry"),
    );
    expect(source.indexOf("export const contentRegistry")).toBeLessThan(
      source.indexOf("setContentFrontendRegistry(contentRegistry)"),
    );
  });

  it("imports one module per plugin, by literal specifier", () => {
    const source = generateContentRegistrySource([
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
    ]);

    expect(source).toContain(
      "import { adminContent as adminContent0 } from '@vitnode/example/admin/content'",
    );
    expect(source).toContain("satisfies ContentFrontendPluginSource[]");
  });

  it("never builds a specifier from a variable", () => {
    const source = generateContentRegistrySource([
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
    ]);

    // No dynamic import at all, and no interpolation anywhere - the doc comment
    // is allowed its backticks, an import statement is not.
    expect(source).not.toContain("import(");
    expect(source).not.toContain("${");

    const imports = source
      .split("\n")
      .filter(line => line.startsWith("import "));

    expect(imports).toHaveLength(4);
    imports.forEach(line => {
      expect(line).toMatch(/ from '[^'`$]+'$/);
    });
  });

  it("is the same bytes whichever order the plugins arrive in", () => {
    const modules = [
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
    ];

    expect(generateContentRegistrySource(modules)).toBe(
      generateContentRegistrySource([...modules].reverse()),
    );
    expect(
      generateContentRegistrySource(modules).indexOf("@vitnode/blog"),
    ).toBeLessThan(
      generateContentRegistrySource(modules).indexOf("@vitnode/example"),
    );
  });

  /**
   * Two ids differing only in punctuation would collide on a binding derived
   * from them.
   */
  it("gives each module its own alias", () => {
    const source = generateContentRegistrySource([
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
    ]);

    expect(source).toContain("adminContent as adminContent0");
    expect(source).toContain("adminContent as adminContent1");
    expect(source).toContain("  adminContent0, // @vitnode/blog");
    expect(source).toContain("  adminContent1, // @vitnode/example");
  });

  it("drops a plugin that is no longer configured", () => {
    const both = generateContentRegistrySource([
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
      {
        pluginId: "@vitnode/example",
        specifier: "@vitnode/example/admin/content",
      },
    ]);
    const one = generateContentRegistrySource([
      { pluginId: "@vitnode/blog", specifier: "@vitnode/blog/admin/content" },
    ]);

    expect(both).toContain("@vitnode/example");
    expect(one).not.toContain("@vitnode/example");
    expect(one).toContain("  adminContent0, // @vitnode/blog");
  });

  it("tells whoever opens it not to edit it", () => {
    const source = generateContentRegistrySource([]);

    expect(source.startsWith("/* oxlint-disable */")).toBe(true);
    expect(source).toContain("generated by VitNode");
  });
});
