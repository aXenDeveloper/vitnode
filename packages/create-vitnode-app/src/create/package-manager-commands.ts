interface PackageManagerCommands {
  add: string;
  createPlugin: string;
  run: string;
  vitnode: string;
}

const PACKAGE_MANAGER_COMMANDS = {
  bun: {
    add: "bun add",
    createPlugin: "bun create vitnode-app{{TAG}} <name> --plugin",
    run: "bun run",
    vitnode: "bun run vitnode",
  },
  npm: {
    add: "npm install",
    createPlugin: "npm create vitnode-app{{TAG}} <name> -- --plugin",
    run: "npm run",
    vitnode: "npx vitnode",
  },
  pnpm: {
    add: "pnpm add",
    createPlugin: "pnpm create vitnode-app{{TAG}} <name> --plugin",
    run: "pnpm",
    vitnode: "pnpm vitnode",
  },
} satisfies Record<string, PackageManagerCommands>;

export const commandsFor = (packageManager: string): PackageManagerCommands =>
  packageManager === "bun" || packageManager === "npm"
    ? PACKAGE_MANAGER_COMMANDS[packageManager]
    : PACKAGE_MANAGER_COMMANDS.pnpm;
