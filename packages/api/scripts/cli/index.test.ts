import { describe, expect, it } from "vitest";

import { runCli } from "./index";
import { createFakeRuntime } from "./testing";

const run = async (
  argv: string[],
  options: Parameters<typeof createFakeRuntime>[0] = {},
) => {
  const runtime = createFakeRuntime(options);
  const code = await runCli(argv, runtime);

  return {
    code,
    errors: runtime.errors(),
    output: runtime.output(),
    raw: runtime.raw(),
  };
};

describe("vitnode", () => {
  it("prints the root help and succeeds", async () => {
    const { code, output } = await run([]);

    expect(code).toBe(0);
    expect(output).toMatchInlineSnapshot(`
      "
        ◆ VitNode
        Build apps and plugins with your AI coding agent.

      Usage
        vitnode <command> [options]

      Commands
        dev                 Start the development environment
        build               Build for production
        start               Start the production server
        check [paths...]    Start the app, open it in a browser, try what it does, report what is broken
        setup [file]        Fill the site from a file: administrator, members, roles, content
        generate <kind>     Generate an app feature, or a plugin's modules, routes and resources
        plugin list         List plugins
        plugin validate     Validate plugins
        doctor              Check plugins for configuration problems
        context             Show what this project is made of
        inspect <what>      Show what plugins register: routes, jobs or events
        skills <command>    List, install, check or update skills for coding agents
        db generate         Generate a migration
        db migrate          Run pending migrations
        db push             Push schema changes (development)
        db status           Show migration status
        i18n <command>      Manage languages and translations
        diagnostics         Summarize TypeScript or Vitest errors

      Examples
        vitnode dev
        vitnode context --feature "classified ads"
        vitnode build --analyze
        vitnode setup --example > site.yaml
        vitnode check
        vitnode g route notes/list --dry-run
        vitnode doctor
        vitnode context --json
        vitnode db migrate --yes

      Run vitnode <command> --help for a command's options.
      "
    `);
  });

  it("prints the same help for --help", async () => {
    expect((await run(["--help"])).output).toBe((await run([])).output);
    expect((await run(["--help"])).code).toBe(0);
  });

  it("prints the version", async () => {
    const { code, output } = await run(["--version"]);

    expect(code).toBe(0);
    expect(output.trim()).toBe("1.2.3-test");
  });
});

describe("usage errors", () => {
  it("refuses an unknown command with exit code 2 and a hint", async () => {
    const { code, errors } = await run(["deploy"]);

    expect(code).toBe(2);
    expect(errors).toContain("✖ unknown command 'deploy'");
    expect(errors).toContain("vitnode --help");
  });

  it("suggests the closest command for a typo", async () => {
    expect((await run(["biuld"])).errors).toContain("Did you mean build?");
  });

  it("refuses an unknown flag on a known command", async () => {
    const { code, errors } = await run(["build", "--minify"]);

    expect(code).toBe(2);
    expect(errors).toContain("unknown option '--minify'");
  });

  it("refuses an unknown subcommand", async () => {
    const { code, errors } = await run(["db", "seed"]);

    expect(code).toBe(2);
    expect(errors).toContain("unknown command 'seed'");
  });

  it("reports errors in plain mode when asked to, without colors", async () => {
    const { errors, raw } = await run(["build", "--plain", "--minify"], {
      interactive: true,
    });

    expect(errors).toContain("[ERROR] unknown option '--minify'");
    expect(raw).not.toContain("\x1b[");
  });

  it("keeps the old flag validation of the legacy commands", async () => {
    expect((await run(["i18n:check", "--cii"])).code).toBe(2);
    expect((await run(["migrate", "--generat"])).code).toBe(2);
  });
});

describe("command help", () => {
  it.each([
    ["check", ["--as", "--no-try", "--keep", "--port", "--stop", "Examples:"]],
    ["build", ["--analyze", "--plain", "--verbose"]],
    ["dev", ["--port", "--host"]],
    ["start", ["--port", "--host"]],
    ["db", ["generate", "migrate", "push", "status"]],
    ["plugin", ["create", "list", "validate"]],
  ])("vitnode %s --help documents its options", async (command, expected) => {
    const { code, output } = await run([command, "--help"]);

    expect(code).toBe(0);
    expected.forEach(option => {
      expect(output).toContain(option);
    });
  });

  it("documents the production guard of db push", async () => {
    const { output } = await run(["db", "push", "--help"]);

    expect(output).toContain("--force");
    expect(output).toContain("--accept-data-loss");
  });
});

describe("errors from commands", () => {
  it("explains a missing project instead of printing a stack", async () => {
    const { code, errors } = await run(["build"], { cwd: "/" });

    expect(code).toBe(1);
    expect(errors).toContain("✖ No package.json found");
    expect(errors).not.toContain("    at ");
  });
});
