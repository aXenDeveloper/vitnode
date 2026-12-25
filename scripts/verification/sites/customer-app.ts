import { existsSync } from "node:fs";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";

import { VerificationError } from "../errors.ts";

/** Packages the documented email and storage setup adds to the app. */
export const CUSTOMER_PACKAGES = ["@vitnode/nodemailer"];

/** Replaces one exact excerpt, or fails when the template no longer has it. */
export const editFile = async (
  path: string,
  edits: readonly (readonly [before: string, after: string])[],
): Promise<void> => {
  let text = await readFile(path, "utf8");
  for (const [before, after] of edits) {
    if (text.split(before).length !== 2) {
      throw new VerificationError(
        "scaffold-mismatch",
        "A documented setup step no longer fits the generated file.",
        [`${path} has to contain once: ${before}`],
      );
    }
    text = text.replace(before, () => after);
  }
  await writeFile(path, text);
};

/**
 * What a site owner adds by following the guides: email over SMTP, uploads on
 * local disk and a payment provider. All end at this machine, so journeys can
 * use them for real.
 *
 * Files in `e2e/app/` are copied over the app afterwards: the provider and the
 * small shop that charges with it. `shop: false` leaves both out, for an app
 * of a release those files were not written for.
 */
export const configureCustomerApp = async (
  session: Session,
  appRoot: string,
  { shop = true }: { shop?: boolean } = {},
): Promise<void> => {
  const manifestPath = join(appRoot, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    dependencies: Record<string, string>;
  };
  manifest.dependencies["@vitnode/nodemailer"] =
    `^${session.candidate.target.version}`;
  manifest.dependencies["@hono/node-server"] = "^2.1";
  // In development a plugin has to be installed under its own id.
  if (shop) manifest.dependencies["local-payments"] = "file:./src/payments";
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  await editFile(join(appRoot, "src/vitnode.api.config.ts"), [
    [
      'import { buildApiConfig } from "@vitnode/api/vitnode.config";\n',
      `import { LocalStorageAdapter } from "@vitnode/api/adapters/storage/local";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { NodemailerEmailAdapter } from "@vitnode/nodemailer";
`,
    ],
    [
      "  i18n: vitNodeConfig.i18n,\n",
      `  i18n: vitNodeConfig.i18n,
  email: {
    adapter: NodemailerEmailAdapter({
      from: process.env.NODE_MAILER_FROM,
      host: process.env.NODE_MAILER_HOST,
      password: process.env.NODE_MAILER_PASSWORD,
      port: Number(process.env.NODE_MAILER_PORT ?? 587),
      user: process.env.NODE_MAILER_USER,
    }),
  },
  storage: { adapter: LocalStorageAdapter() },
`,
    ],
  ]);
  if (shop) {
    await editFile(join(appRoot, "src/vitnode.api.config.ts"), [
      [
        'import { NodemailerEmailAdapter } from "@vitnode/nodemailer";\n',
        `import { NodemailerEmailAdapter } from "@vitnode/nodemailer";
import { localPayments } from "./payments/local-provider";
import { localPaymentsPlugin } from "./payments/plugin";
`,
      ],
      ["  plugins: [", "  plugins: [localPaymentsPlugin(), "],
      [
        "  storage: { adapter: LocalStorageAdapter() },\n",
        `  payments: { providers: [localPayments.provider] },
  storage: { adapter: LocalStorageAdapter() },
`,
      ],
    ]);
  }
  await editFile(join(appRoot, "src/server/vitnode-api.server.ts"), [
    [
      'import { OpenAPIHono } from "@hono/zod-openapi";\n',
      `import { serveStatic } from "@hono/node-server/serve-static";
import { OpenAPIHono } from "@hono/zod-openapi";
import { storageStaticHeadersMiddleware } from "@vitnode/api/middlewares/storage-static.middleware";
import { mkdirSync } from "node:fs";
`,
    ],
    [
      "  VitNodeAPI({ app, vitNodeApiConfig });\n",
      `  const staticStorage = vitNodeApiConfig.storage?.adapter?.static;
  if (staticStorage) {
    mkdirSync(staticStorage.root, { recursive: true });
    app.get(
      staticStorage.mountPath,
      storageStaticHeadersMiddleware(),
      serveStatic({
        root: staticStorage.root,
        rewriteRequestPath: path =>
          path.startsWith(staticStorage.stripPrefix)
            ? path.slice(staticStorage.stripPrefix.length)
            : path,
      }),
    );
  }

  VitNodeAPI({ app, vitNodeApiConfig });
`,
    ],
  ]);

  const overlay = join(session.root, "e2e/app");
  if (shop && existsSync(overlay))
    await cp(overlay, appRoot, { recursive: true });
};

/** The strings journeys look for. Everything else stays in English. */
const POLISH = {
  "core.auth.sign_in.submit": "Zaloguj się",
  "core.global.close": "Zamknij",
  "core.global.login": "Zaloguj",
  "core.global.mobile_nav.menu": "Menu strony",
  "core.global.nav_items.search": "Szukaj",
  "core.global.preferences": "Ustawienia wyglądu",
  "core.global.register": "Załóż konto",
};

/** Adds a second language with the CLI, the way its guide describes. */
export const addPolish = async (
  session: Session,
  { appRoot, signal }: { appRoot: string; signal: AbortSignal },
): Promise<void> => {
  await session.run({
    args: [
      join(appRoot, "node_modules/.bin/vitnode"),
      "i18n",
      "create",
      "pl",
      "Polski",
    ],
    command: "node",
    cwd: appRoot,
    log: "i18n-create",
    reason: "command-failed",
    signal,
  });

  const locales = join(appRoot, "src/locales");
  const core = join(locales, "@vitnode/core/pl.json");
  const messages = JSON.parse(await readFile(core, "utf8")) as object;
  for (const [key, text] of Object.entries(POLISH)) {
    const path = key.split(".");
    const last = path.pop() ?? "";
    const parent = path.reduce<unknown>(
      (value, name) => (value as Record<string, unknown> | undefined)?.[name],
      messages,
    ) as Record<string, unknown> | undefined;
    if (typeof parent?.[last] !== "string") {
      throw new VerificationError(
        "scaffold-mismatch",
        `The core translations no longer have "${key}".`,
      );
    }
    parent[last] = text;
  }
  await writeFile(core, JSON.stringify(messages, null, 2));

  // `create` seeds the packages only; the app's own file is the owner's work.
  await cp(join(locales, "app/en.json"), join(locales, "app/pl.json"));
  await editFile(join(locales, "app.ts"), [
    [
      '    "@vitnode/blog": () => import("./@vitnode/blog/pl.json"),\n',
      '    "app": () => import("./app/pl.json"),\n    "@vitnode/blog": () => import("./@vitnode/blog/pl.json"),\n',
    ],
  ]);
};
