import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createTestContext } from "./cli/testing";
import {
  i18nDelete,
  removeLocaleFromConfig,
  removeMessagesFromConfig,
} from "./i18n-delete";

const config = `import type { VitNodeI18nConfig } from "@vitnode/core/lib/i18n/types";

export const i18n = {
  defaultLocale: "en",
  locales: [
    { code: "de", name: "Deutsch" },
    { code: "en", name: "English" },
    { code: "pl", name: "Polski" },
  ],
  messages: {
    de: {
      "@vitnode/blog": () => import("./locales/@vitnode/blog/de.json"),
      "@vitnode/core": () => import("./locales/@vitnode/core/de.json"),
    },
    pl: {
      "@vitnode/core": () => import("./locales/@vitnode/core/pl.json"),
    },
  },
} satisfies VitNodeI18nConfig;
`;

describe("removeLocaleFromConfig", () => {
  it("drops the matching locale and leaves the others", () => {
    const out = removeLocaleFromConfig(config, "de");

    expect(out).not.toContain('{ code: "de", name: "Deutsch" }');
    expect(out).toContain('{ code: "en", name: "English" },');
    expect(out).toContain('{ code: "pl", name: "Polski" },');
  });

  it("only matches an exact code, not a prefix", () => {
    const withRegion = config.replace(
      '{ code: "de", name: "Deutsch" },',
      '{ code: "de", name: "Deutsch" },\n    { code: "de-AT", name: "Austrian" },',
    );
    const out = removeLocaleFromConfig(withRegion, "de");

    // The region variant survives when we delete plain `de`.
    expect(out).toContain('{ code: "de-AT", name: "Austrian" },');
    expect(out).not.toContain('{ code: "de", name: "Deutsch" }');
  });

  it("returns the source unchanged for an unknown code", () => {
    expect(removeLocaleFromConfig(config, "fr")).toBe(config);
  });

  it("only touches the locales array, not a flat object sharing the code", () => {
    // An inline config can carry an unrelated `{ code: "de" }` (here a plugin
    // option) before the locales array; it must survive the removal.
    const inline = `export const config = buildConfig({
  plugins: [somePlugin({ code: "de" })],
  i18n: {
    defaultLocale: "en",
    locales: [
      { code: "de", name: "Deutsch" },
      { code: "en", name: "English" },
    ],
  },
});
`;
    const out = removeLocaleFromConfig(inline, "de");

    // The plugin option is left intact...
    expect(out).toContain('somePlugin({ code: "de" })');
    // ...while the actual locale entry is gone.
    expect(out).not.toContain('{ code: "de", name: "Deutsch" }');
    expect(out).toContain('{ code: "en", name: "English" },');
  });
});

describe("removeMessagesFromConfig", () => {
  it("drops the matching messages block and keeps the rest", () => {
    const out = removeMessagesFromConfig(config, "de");

    expect(out).not.toContain(
      '"@vitnode/blog": () => import("./locales/@vitnode/blog/de.json")',
    );
    // The `pl` block is untouched.
    expect(out).toContain("pl: {");
    expect(out).toContain(
      '"@vitnode/core": () => import("./locales/@vitnode/core/pl.json"),',
    );
  });

  it("does not mistake a longer key ending in the code for the locale", () => {
    const source = `const map = {\n  mode: { a: 1 },\n  "x-de": { b: 2 },\n};\n`;

    expect(removeMessagesFromConfig(source, "de")).toBe(source);
  });

  it("returns the source unchanged when the locale has no block", () => {
    // `de` is declared but imagine only its files exist, not a messages block.
    const noBlock = removeMessagesFromConfig(config, "de");
    expect(removeMessagesFromConfig(noBlock, "de")).toBe(noBlock);
  });
});

describe("remove then the config still parses as expected", () => {
  it("fully unwires a locale", () => {
    const out = removeMessagesFromConfig(
      removeLocaleFromConfig(config, "de"),
      "de",
    );

    expect(out).not.toContain('"de"');
    expect(out).not.toContain("Deutsch");
    expect(out).toContain('{ code: "en", name: "English" },');
    expect(out).toContain("pl: {");
  });
});

describe("i18nDelete", () => {
  it("unregisters the deleted files from the app's messages too", async () => {
    const app = mkdtempSync(join(tmpdir(), "vitnode-i18n-delete-"));
    const locales = join(app, "src", "locales");
    const messages = join(locales, "app.ts");
    try {
      mkdirSync(join(locales, "app"), { recursive: true });
      writeFileSync(join(locales, "app", "de.json"), "{}");
      writeFileSync(
        join(app, "src", "vitnode.config.ts"),
        `export const vitNodeConfig = {
  i18n: {
    defaultLocale: "en",
    locales: [
      { code: "de", name: "Deutsch" },
      { code: "en", name: "English" },
    ],
  },
  plugins: [],
};
`,
      );
      writeFileSync(
        messages,
        `export const appMessages = {
  "de": {
    "app": () => import("./app/de.json"),
  },
  en: {
    app: async () => await import("./app/en.json"),
  },
};
`,
      );
      const { context, runtime } = createTestContext({ cwd: app });

      await i18nDelete({ code: "de", context, yes: true });

      expect(existsSync(join(locales, "app", "de.json"))).toBe(false);
      expect(readFileSync(messages, "utf-8")).toBe(`export const appMessages = {
  en: {
    app: async () => await import("./app/en.json"),
  },
};
`);
      expect(runtime.output()).toContain("update  src/locales/app.ts");
    } finally {
      rmSync(app, { force: true, recursive: true });
    }
  });
});
