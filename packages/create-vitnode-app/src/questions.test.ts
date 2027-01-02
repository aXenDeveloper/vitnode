import { Command } from "commander";
import { describe, expect, it, vi } from "vitest";

import { createQuestionsCli } from "./questions.js";

const answersFor = async (options: Record<string, unknown>) => {
  const program = new Command();
  for (const [name, value] of Object.entries({
    skillsTarget: "both",
    ...options,
  })) {
    program.setOptionValue(name, value);
  }

  return await createQuestionsCli(program, false);
};

describe("answers without a terminal", () => {
  it("takes the simplest working app, with the package manager that ran it", async () => {
    vi.stubEnv("npm_config_user_agent", "pnpm/11.1.0 npm/? node/v24.15.0");
    try {
      await expect(answersFor({})).resolves.toMatchObject({
        deploy: "node",
        docker: false,
        git: true,
        install: true,
        mode: "singleApp",
        monorepo: false,
        oxlint: false,
        packageManager: "pnpm",
        plugins: [],
        skills: ["agents", "claude"],
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps every option that was given", async () => {
    const given = {
      deploy: "bun",
      docker: true,
      mode: "apiMonorepo",
      monorepo: true,
      oxlint: true,
      packageManager: "npm",
      plugins: ["forum"],
      port: 4000,
      title: "Golden Crumb",
    };

    await expect(answersFor(given)).resolves.toMatchObject(given);
  });

  it.each([
    [{ skipGit: true, skipInstall: true }],
    [{ git: false, install: false }],
  ])("leaves git and the install out with %j", async options => {
    await expect(answersFor(options)).resolves.toMatchObject({
      git: false,
      install: false,
    });
  });
});
