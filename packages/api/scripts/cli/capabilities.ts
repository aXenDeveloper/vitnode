/**
 * Every public command by its stable id - what `vitnode context` reports as
 * `capabilities`, so an agent can check that a command exists before using it.
 *
 * `json` marks the commands that accept `--json`.
 */
export const CLI_COMMANDS = {
  build: { json: false },
  context: { json: true },
  "db.generate": { json: false },
  "db.migrate": { json: false },
  "db.push": { json: false },
  "db.status": { json: true },
  dev: { json: false },
  diagnostics: { json: false },
  doctor: { json: true },
  generate: { json: false },
  "generate.module": { json: false },
  "generate.resource": { json: false },
  "generate.route": { json: false },
  "generate.service": { json: false },
  "i18n.check": { json: false },
  "i18n.create": { json: false },
  "i18n.delete": { json: false },
  "i18n.update": { json: false },
  "i18n.update-ai": { json: false },
  "inspect.events": { json: true },
  "inspect.jobs": { json: true },
  "inspect.routes": { json: true },
  "plugin.list": { json: true },
  "plugin.validate": { json: true },
  "skills.check": { json: true },
  "skills.install": { json: true },
  "skills.list": { json: true },
  "skills.update": { json: true },
  start: { json: false },
  "upgrade.apply": { json: true },
  "upgrade.check": { json: true },
  "upgrade.plan": { json: true },
  "upgrade.verify": { json: true },
} as const satisfies Record<string, { json: boolean }>;

export type CommandId = keyof typeof CLI_COMMANDS;

export type JsonCommandId = {
  [Id in CommandId]: (typeof CLI_COMMANDS)[Id]["json"] extends true
    ? Id
    : never;
}[CommandId];

const COMMAND_IDS = Object.keys(CLI_COMMANDS).sort() as CommandId[];

export const CLI_CAPABILITIES: readonly CommandId[] = COMMAND_IDS;

export const JSON_COMMANDS: readonly CommandId[] = COMMAND_IDS.filter(
  id => CLI_COMMANDS[id].json,
);

const isCommandId = (id: string): id is CommandId =>
  Object.hasOwn(CLI_COMMANDS, id);

/** The part of `argv` options are read from: everything before a bare `--`. */
export const optionArguments = (argv: readonly string[]): readonly string[] => {
  const end = argv.indexOf("--");

  return end === -1 ? argv : argv.slice(0, end);
};

/**
 * The command a line names, read without parsing it - so a run that fails on
 * a bad flag can still say which command it was.
 */
export const commandIdOf = (argv: readonly string[]): CommandId | null => {
  const [first, second] = optionArguments(argv).filter(
    argument => !argument.startsWith("-"),
  );
  if (first === undefined) return null;
  const group = first === "g" ? "generate" : first;
  const nested = `${group}.${second ?? ""}`;
  if (isCommandId(nested)) return nested;

  return isCommandId(group) ? group : null;
};
