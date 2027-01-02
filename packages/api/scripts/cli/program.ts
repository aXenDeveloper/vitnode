import { Command, Option } from "commander";

import type { SkillsSelectOptions } from "./commands/skills";
import type { CommandContext, OutputOptions } from "./context";
import type { Ui } from "./ui/ui";

import { readVisitors } from "./check/visitors";
import {
  CLI_DESCRIPTION,
  describeCommand,
  renderExamples,
  renderRootHelp,
} from "./help";

/**
 * A command's handler, resolved lazily: `vitnode --help` imports none of them,
 * and `vitnode db status` never loads Vite.
 */
type Handler<O> = (context: CommandContext, options: O) => Promise<number>;

export interface ProgramHooks {
  /** The line as typed, for a command in which the order of options counts. */
  argv: readonly string[];
  /** Builds the context a handler runs with, from that command's own flags. */
  context: (options: OutputOptions) => CommandContext;
  /** Records what the CLI should exit with once the handler resolves. */
  setExitCode: (code: number) => void;
  /** Where commander's own output (help, usage errors) is written. */
  ui: Ui;
  version: string;
}

const outputOptions = (command: Command): Command =>
  command
    .option("--plain", "plain, line-based output without colors or animation")
    .option("--verbose", "show underlying tool output and full stack traces");

/** Output options of a command listed with `json: true` in `CLI_COMMANDS`. */
const jsonOutputOptions = (command: Command): Command =>
  outputOptions(command).option(
    "--json",
    "print one JSON object on stdout instead of text",
  );

export const createProgram = (hooks: ProgramHooks): Command => {
  const run =
    <O extends OutputOptions>(
      load: () => Promise<Handler<O>>,
      fromArguments?: (values: unknown[]) => Partial<O>,
    ) =>
    async (...actionArgs: unknown[]) => {
      // Commander passes the positionals first and the command itself last.
      const command = actionArgs[actionArgs.length - 1] as Command;
      const options = {
        ...command.opts<O>(),
        ...fromArguments?.(command.processedArgs as unknown[]),
      };
      const handler = await load();

      hooks.setExitCode(await handler(hooks.context(options), options));
    };

  const program = new Command("vitnode")
    .description(CLI_DESCRIPTION)
    .version(hooks.version, "-v, --version", "print the VitNode version")
    .helpOption("-h, --help", "show help")
    .helpCommand(false)
    .showSuggestionAfterError(true)
    .exitOverride()
    .configureOutput({
      // Usage errors are thrown and reported by the CLI's own boundary, in the
      // same style as every other failure - not printed here as well.
      outputError: () => undefined,
      writeErr: text => {
        hooks.ui.writeError(text.trimEnd());
      },
      writeOut: text => {
        hooks.ui.line(text.trimEnd());
      },
    })
    .configureHelp({
      styleCommandText: text => hooks.ui.colors.command(text),
      styleTitle: text => hooks.ui.colors.bold(text),
    });

  program.helpInformation = () => renderRootHelp(hooks.ui);

  jsonOutputOptions(program.command("context"))
    .description(describeCommand("context"))
    .action(
      run(async () => (await import("./commands/context")).runContextCommand),
    );

  outputOptions(program.command("dev"))
    .description(describeCommand("dev"))
    .option("-p, --port <port>", "port for the dev server")
    .option("--host [host]", "listen on all addresses, or on the given host")
    .option(
      "--no-typecheck",
      "plugin package: do not run the type checker (tsc --watch)",
    )
    .option(
      "--no-db-prepare",
      "skip the database bootstrap (the workspace already ran db:prepare)",
    )
    .action(run(async () => (await import("./commands/dev")).runDevCommand));

  outputOptions(program.command("build"))
    .description(describeCommand("build"))
    .option("--analyze", "show what contributes to the largest client bundles")
    .action(
      run(async () => (await import("./commands/build")).runBuildCommand),
    );

  outputOptions(program.command("start"))
    .description(describeCommand("start"))
    .option("-p, --port <port>", "port for the production server")
    .option("--host <host>", "host for the production server")
    .action(
      run(async () => (await import("./commands/start")).runStartCommand),
    );

  outputOptions(program.command("check"))
    .description(describeCommand("check [paths...]"))
    .argument(
      "[paths...]",
      "pages to open, such as /orders. Without any: the home page, every plugin and feature, and the AdminCP",
    )
    .option(
      "--as <account>",
      "open the paths after it as this account of site.yaml (email or name). Without it, features open as a member and as the administrator",
    )
    .addOption(
      new Option(
        "--try",
        "the default, but a failure when it can't",
      ).hideHelp(),
    )
    .option(
      "--no-try",
      "skip the temporary-member API tests. Schema preparation and startup can still apply migrations",
    )
    .option("--keep", "leave the app running that the check starts")
    .option(
      "--allow-remote-database",
      "allow the temporary-member API tests on a remote development database",
    )
    .option("-p, --port <port>", "port of the app (default: PORT, or 3000)")
    .option("--stop", "stop this app's running server")
    .addHelpText("after", renderExamples("check"))
    .action(
      run(
        async () => (await import("./commands/check")).runCheckCommand,
        () => ({
          visitors: readVisitors(
            hooks.argv.slice(hooks.argv.indexOf("check") + 1),
            new Set(["--port", "-p"]),
          ),
        }),
      ),
    );

  const setup = outputOptions(program.command("setup"));
  setup
    .description(describeCommand("setup [file]"))
    .argument("[file]", "the setup file (default: site.yaml)")
    .option("--check", "check the file without writing anything")
    .option("--example", "print a short valid file for the installed plugins")
    // Handled by the command: the names `can:` takes depend on the app's plugins.
    .helpOption(false)
    .option("-h, --help", "show help and every moderator permission")
    .action(
      run(
        async () => (await import("./commands/setup")).runSetupCommand,
        ([file]) => ({
          file: file as string | undefined,
          helpText: setup.helpInformation(),
        }),
      ),
    );

  registerFeatureContext(program, run);

  const plugin = program
    .command("plugin")
    .description("List and validate plugins")
    .addHelpText(
      "after",
      "\nCreate a plugin with: npx create-vitnode-app --plugin <name>",
    );

  jsonOutputOptions(plugin.command("list"))
    .description(describeCommand("plugin list"))
    .action(
      run(
        async () =>
          (await import("./commands/plugin-list")).runPluginListCommand,
      ),
    );

  jsonOutputOptions(plugin.command("validate"))
    .description(describeCommand("plugin validate"))
    .argument("[name]", "plugin id, package name or folder (default: all)")
    .action(
      run(
        async () =>
          (await import("./commands/plugin-validate")).runPluginValidateCommand,
        ([name]) => ({ name: name as string | undefined }),
      ),
    );

  outputOptions(program.command("diagnostics"))
    .description(describeCommand("diagnostics"))
    .argument("<file>", "TypeScript text log or Vitest JSON report")
    .option("--limit <count>", "maximum distinct issues to print (1-100)")
    .action(
      run(
        async () =>
          (await import("./commands/diagnostics")).runDiagnosticsCommand,
        ([file]) => ({ file: file as string }),
      ),
    );

  registerGenerateCommands(program, run);

  jsonOutputOptions(program.command("doctor"))
    .description(describeCommand("doctor"))
    .argument(
      "[name]",
      "plugin package name or folder (default: all, or the one you are in)",
    )
    .option(
      "--strict",
      "exit with 1 on warnings too, not only on errors and checks that could not run (for CI)",
    )
    .action(
      run(
        async () => (await import("./commands/doctor")).runDoctorCommand,
        ([name]) => ({ name: name as string | undefined }),
      ),
    );

  const inspect = program
    .command("inspect")
    .helpCommand(false)
    .description(describeCommand("inspect <what>"));
  const inspectHandlers = async () => import("./commands/inspect");
  for (const [kind, description, handler] of [
    [
      "routes",
      "Routes, their paths and declared staff permissions",
      "runInspectRoutesCommand",
    ],
    ["jobs", "Cron jobs and queue tasks", "runInspectJobsCommand"],
    ["events", "Event listeners and WebSockets", "runInspectEventsCommand"],
  ] as const) {
    jsonOutputOptions(inspect.command(kind))
      .description(description)
      .argument(
        "[name]",
        "plugin package name or folder (default: all, or the one you are in)",
      )
      .action(
        run(
          async () => (await inspectHandlers())[handler],
          ([name]) => ({ name: name as string | undefined }),
        ),
      );
  }

  const db = program
    .command("db")
    .description("Generate, apply and inspect database migrations");

  outputOptions(db.command("generate"))
    .description(describeCommand("db generate"))
    .option("--name <name>", "migration name")
    .option(
      "--renamed <old=new...>",
      "tables and columns that got another name; the rest is new",
    )
    .option(
      "--replaced",
      "nothing was renamed: drop the old ones with what they hold",
    )
    .action(
      run(async () => (await import("./commands/db")).runDbGenerateCommand),
    );

  outputOptions(db.command("migrate"))
    .description(describeCommand("db migrate"))
    .option("-y, --yes", "apply without asking")
    .action(
      run(async () => (await import("./commands/db")).runDbMigrateCommand),
    );

  outputOptions(db.command("push"))
    .description(describeCommand("db push"))
    .option("-y, --yes", "apply without asking")
    .option("--accept-data-loss", "allow statements that may delete data")
    .addOption(
      new Option(
        "--force",
        "allow pushing when NODE_ENV is production",
      ).default(false),
    )
    .action(run(async () => (await import("./commands/db")).runDbPushCommand));

  jsonOutputOptions(db.command("status"))
    .description(describeCommand("db status"))
    .action(
      run(async () => (await import("./commands/db")).runDbStatusCommand),
    );

  registerSkillsCommands(program, run);
  registerI18nCommands(program, run);
  registerLegacyCommands(program, run);

  // Pass the subcommand and its flags together so generate can stop at its child.
  return program.enablePositionalOptions();
};

type Run = <O extends OutputOptions>(
  load: () => Promise<Handler<O>>,
  fromArguments?: (values: unknown[]) => Partial<O>,
) => (...actionArgs: unknown[]) => Promise<void>;

const registerSkillsCommands = (program: Command, run: Run) => {
  const handlers = async () => import("./commands/skills");
  const skills = program
    .command("skills")
    .description(describeCommand("skills <command>"));
  const named =
    <O extends SkillsSelectOptions>() =>
    ([names]: unknown[]) =>
      ({ names }) as Partial<O>;
  const select = (command: Command) =>
    jsonOutputOptions(command)
      .argument("[names...]", "skill names (default: all)")
      .option("--target <target>", "agents, claude or both");
  const writes = (command: Command) =>
    select(command)
      .option("--dry-run", "show the changes without writing them")
      .option("-y, --yes", "write without asking")
      .option(
        "--keep-local <names...>",
        "keep this project's version of these skills or files",
      );

  jsonOutputOptions(skills.command("list"))
    .description("List the available and installed skills")
    .action(run(async () => (await handlers()).runSkillsListCommand));

  writes(skills.command("install"))
    .description("Add skills that aren't there yet")
    .action(
      run(async () => (await handlers()).runSkillsInstallCommand, named()),
    );

  select(skills.command("check"))
    .description("Check the installed skills, exit 1 when they need an update")
    .action(run(async () => (await handlers()).runSkillsCheckCommand, named()));

  writes(skills.command("update"))
    .description("Update the installed skills and keep your own changes")
    .action(
      run(async () => (await handlers()).runSkillsUpdateCommand, named()),
    );
};

/**
 * `vitnode i18n <command>`, plus each command under its older `i18n:<command>`
 * name - hidden, but parsed by the same definition, so the two spellings
 * cannot accept different flags.
 */
const registerI18nCommands = (program: Command, run: Run) => {
  const handlers = async () => import("./commands/i18n");
  const i18n = program
    .command("i18n")
    .description(describeCommand("i18n <command>"));

  const define = (
    name: string,
    legacyName: string,
    build: (command: Command) => Command,
  ) => {
    build(outputOptions(i18n.command(name)));
    build(outputOptions(program.command(legacyName, { hidden: true })));
  };

  define("check", "i18n:check", command =>
    command
      .description("Find missing, unknown and unloaded translations")
      .option("--ci", "also fail on missing keys")
      .action(run(async () => (await handlers()).runI18nCheckCommand)),
  );

  define("create", "i18n:create", command =>
    command
      .description("Add a language")
      .argument("[code]", "locale code, e.g. pl or pt-BR")
      .argument("[name...]", "language name, e.g. Polski")
      .action(
        run(
          async () => (await handlers()).runI18nCreateCommand,
          ([code, name]) => ({
            code: code as string | undefined,
            name: name as string[] | undefined,
          }),
        ),
      ),
  );

  define("delete", "i18n:delete", command =>
    command
      .description("Remove a language")
      .argument("[code]", "locale code to remove")
      .option("-y, --yes", "remove without asking")
      .action(
        run(
          async () => (await handlers()).runI18nDeleteCommand,
          ([code]) => ({ code: code as string | undefined }),
        ),
      ),
  );

  define("update", "i18n:update", command =>
    command
      .description("Sync translation files with the default language")
      .action(run(async () => (await handlers()).runI18nUpdateCommand)),
  );

  define("update-ai", "i18n:update:ai", command =>
    command
      .description("Translate missing strings with an AI model")
      .argument("[codes...]", "locale codes (default: ask, or every language)")
      .option("--model <id>", "AI model id from vitnode.api.config.ts")
      .option("--concurrency <n>", "model calls in parallel")
      .action(
        run(
          async () => (await handlers()).runI18nUpdateAiCommand,
          ([codes]) => ({ codes: codes as string[] | undefined }),
        ),
      ),
  );
};

/** Keep ordinary project context intact when the CLI provides it. */
const registerFeatureContext = (program: Command, run: Run) => {
  const project = program.commands.find(item => item.name() === "context");
  const action = run(
    async () => (await import("./commands/context-feature")).runFeatureCommand,
    () => {
      const gen = program.commands.find(cmd => cmd.name() === "generate");
      const resource = gen?.commands.find(cmd => cmd.name() === "resource");

      return { flags: resource?.options.map(option => option.long ?? "") };
    },
  );
  const context =
    project ??
    outputOptions(program.command("context"))
      .description("Find VitNode capabilities for a feature")
      .option("--json", "print one JSON object on stdout")
      .action(action);

  context.option(
    "--feature [description]",
    "suggest APIs, UI and plugins to reuse",
  );
  context.option(
    "--compact",
    "show only project paths and registrations, or a short feature plan",
  );
  // Commander emits the option before dispatching this invocation's action.
  project?.on("option:feature", () => {
    project.action(action);
  });
};

/**
 * The commands that existed before the CLI had a public surface.
 *
 * Kept working - they are in generated projects' `package.json` files and in
 * deployment guides - but left out of the root help, which lists the commands a
 * developer should reach for today.
 */
const registerLegacyCommands = (program: Command, run: Run) => {
  const legacy = async () => import("./commands/legacy");

  outputOptions(program.command("db:prepare", { hidden: true }))
    .description("Generate and apply migrations, then seed initial data")
    .action(run(async () => (await legacy()).runDbPrepareCommand));

  outputOptions(program.command("migrate", { hidden: true }))
    .description("Same as db:prepare; --generate only generates")
    .option("--generate", "only generate migrations")
    .action(run(async () => (await legacy()).runMigrateCommand));
};

const registerGenerateCommands = (program: Command, run: Run) => {
  const handlers = async () => import("./commands/generate");
  const generate = program
    .command("generate")
    .alias("g")
    .helpCommand(false)
    .description(describeCommand("generate <kind>"))
    .addHelpText(
      "after",
      "\nExamples:\n  vitnode g feature ideas\n  vitnode g module notes\n  vitnode g route notes/show --path '/{id}'\n  vitnode g route admin/notes/create --permission notes.can_create --declare-permission\n  vitnode g resource notes --kind api --fields title:string,body:string\n  vitnode g module notes --dry-run",
    );

  const common = (command: Command): Command =>
    outputOptions(command)
      .option(
        "--project <name|path>",
        "plugin to generate into: exact package name or folder (default: the plugin you are in)",
      )
      .option("--dry-run", "show the planned diff without writing anything")
      .option("--summary", "preview changed paths only, without writing");

  // Keep the parent flags local to the spec invocation. A dry run after
  // "resource" must still reach the resource handler.
  common(generate)
    .enablePositionalOptions()
    .option(
      "--from <file>",
      "generate plugin resources from a YAML or JSON app spec",
    )
    .hook("preSubcommand", parent => {
      if (Object.keys(parent.opts()).length > 0) {
        parent.error(
          "Place options after the subcommand, or use generate --from without a subcommand.",
        );
      }
    })
    .action(
      run(
        async () =>
          (await import("./commands/generate-app")).runGenerateAppCommand,
      ),
    );

  outputOptions(generate.command("feature"))
    .description("Create a feature of this app in src/features: two files")
    .argument("<name>", "its folder and URL, e.g. ideas")
    .option(
      "--plugin",
      "create it in plugins, as a package to reuse on other sites",
    )
    .action(
      run(
        async () =>
          (await import("./commands/generate-feature"))
            .runGenerateFeatureCommand,
        ([name]) => ({ name: name as string }),
      ),
    );

  common(generate.command("module"))
    .description("Create an API module and register it")
    .argument("<name>", "module path, e.g. notes or admin/notes")
    .option("--admin", "create it in the admin module tree (admin/<name>)")
    .option("--parents", "also create missing parent modules")
    .action(
      run(
        async () => (await handlers()).runGenerateModuleCommand,
        ([name]) => ({ name: name as string }),
      ),
    );

  common(generate.command("route"))
    .description("Create a typed route and add it to its module")
    .argument("<target>", "<module path>/<route name>, e.g. notes/list")
    .option("-m, --method <method>", "get, post, put, patch or delete")
    .option("--path <path>", "path relative to the module, e.g. / or /{id}")
    .option(
      "--id-type <type>",
      "schema of path parameters: string or number",
      "string",
    )
    .option(
      "--admin",
      "put the route in the admin module tree (admin/<module>)",
    )
    .option(
      "--permission <module.permission>",
      "admin staff permission that guards the route",
    )
    .option(
      "--declare-permission",
      "declare the permission in the plugin's defineStaffPermissions module when it is missing",
    )
    .option("--parents", "also create missing modules")
    .action(
      run(
        async () => (await handlers()).runGenerateRouteCommand,
        ([target]) => ({ target: target as string }),
      ),
    );

  common(generate.command("resource"))
    .description("Create an API module or a Content Engine resource")
    .argument("<name>", "module path for the resource, e.g. notes")
    .option("--kind <kind>", "what to generate: api or content")
    .option(
      "--fields <fields>",
      "fields as name:type, e.g. title:string,pinned?:boolean",
    )
    .option(
      "--id-type <type>",
      "api: string or number (default string); content: serial, uuid or bigint (default serial)",
    )
    .option("--admin", "api: create it in the admin module tree (admin/<name>)")
    .option(
      "--content-id <id>",
      "content: the content type id, plugin.entity (default: derived)",
    )
    .option(
      "--table <name>",
      "content: the table name (default: <plugin>_<name>)",
    )
    .option("--singular <label>", "content: singular label, e.g. Article")
    .option("--publication", "content: add drafts and publication")
    .option("--public-api", "content: expose published records for reading")
    .option("--ownership", "content: add an author field")
    .option(
      "--public-write",
      "content: allow members to create and edit their own records",
    )
    .option(
      "--approval",
      "content: queue member submissions and edits for review by section",
    )
    .option(
      "--search <fields>",
      "content: public search fields, comma-separated",
    )
    .option(
      "--sort <fields>",
      "content: orderable public fields, comma-separated",
    )
    .option(
      "--reactions",
      "content: allow members to react to published records",
    )
    .option("--comments", "content: add threaded member comments")
    .option(
      "--pages <pages>",
      "content: crud or pages from list,details,create,edit,mine",
    )
    .option("--tests", "content: generate Vitest tests for the resource")
    .option(
      "--permission-module <module>",
      "admin resources: permission module for can_view, can_create, can_edit and can_delete",
    )
    .option(
      "--declare-permission",
      "declare missing permissions in the plugin's defineStaffPermissions module",
    )
    .option("--parents", "also create missing parent modules")
    .action(
      run(
        async () => (await handlers()).runGenerateResourceCommand,
        ([name]) => ({ name: name as string }),
      ),
    );

  common(generate.command("service"))
    .description("Create an empty service factory in a module")
    .argument("<module>", "module path, e.g. notes")
    .option(
      "--admin",
      "the module is in the admin module tree (admin/<module>)",
    )
    .action(
      run(
        async () => (await handlers()).runGenerateServiceCommand,
        ([name]) => ({ name: name as string }),
      ),
    );
};
