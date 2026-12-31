# Projects older than the skills

Use this when `{{VITNODE}} upgrade check` or `{{VITNODE}} context` is an unknown command. Install a newer VitNode CLI in a folder outside the project and run it from the app. Nothing in the project changes: no `package.json`, no lockfile, no `node_modules`.

## Install the CLI beside the project

Choose one exact version that has the command you need, such as the version you plan to upgrade to. Don't use a tag like `canary`: it can point to another release tomorrow. In a POSIX shell, replace `<version>` and run:

```bash
VITNODE_TOOLS="$(mktemp -d)"
cd "$VITNODE_TOOLS"
echo '{ "private": true }' > package.json
{{#if pm:bun}}
bun add --exact --ignore-scripts @vitnode/api@<version>
{{/if}}
{{#if pm:pnpm}}
pnpm add --save-exact --ignore-scripts @vitnode/api@<version>
{{/if}}
{{#if !pm:bun}}
{{#if !pm:pnpm}}
npm install --save-exact --ignore-scripts @vitnode/api@<version>
{{/if}}
{{/if}}
```

## Run it from the app

Go to the project's {{APP}} and start the CLI by its full path:

```bash
node "$VITNODE_TOOLS/node_modules/@vitnode/api/dist/scripts/scripts.js" context --json
```

The CLI finds the project from the current folder, never from its own. `data.cli.matchesProject` is `false`, because the project has another version installed.

Use this CLI for `context`, `skills`, `upgrade check`, `upgrade plan` and `upgrade apply`. Commands that load the project's code or schema, such as `doctor` and `db`, belong to the installed version: run those with `{{VITNODE}}`.

For an upgrade, pass its own version as the target. The plan and the CLI that applies it then belong to the same release:

```bash
node "$VITNODE_TOOLS/node_modules/@vitnode/api/dist/scripts/scripts.js" upgrade plan --target <version> --out upgrade-plan.json
```

## Go back to the installed CLI

After `upgrade apply`, `{{VITNODE}} --version` in {{APP}} prints the target version. Run `{{VITNODE}} upgrade verify` with that CLI, use it from then on, and delete the folder:

```bash
rm -rf "$VITNODE_TOOLS"
```
