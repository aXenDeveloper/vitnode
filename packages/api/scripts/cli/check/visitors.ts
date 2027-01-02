import { UserError } from "../errors";

/** Pages to open, and the account that opens them. */
export interface VisitorPaths {
  paths: string[];
  /** As `--as` names it. `null` for a guest. */
  who: null | string;
}

/**
 * Who opens what: `--as` applies to the paths after it, and those before the
 * first one are a guest's. A single `--as` behind every path applies to all of
 * them. Read from the raw arguments, since a parsed line forgets the order.
 *
 * @throws {UserError} When an account of several has nothing to open.
 */
export const readVisitors = (
  /** What follows `vitnode check`. */
  args: readonly string[],
  /** Other options that take a value, which is no path. */
  valueOptions: ReadonlySet<string>,
): VisitorPaths[] => {
  const guest: VisitorPaths = { paths: [], who: null };
  const visitors = [guest];
  const end = args.indexOf("--");
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const isOption = argument.startsWith("-") && (end === -1 || index < end);
    if (argument === "--as" && isOption) {
      index += 1;
      visitors.push({ paths: [], who: args[index] });
    } else if (argument.startsWith("--as=") && isOption) {
      visitors.push({ paths: [], who: argument.slice("--as=".length) });
    } else if (isOption) {
      if (valueOptions.has(argument)) index += 1;
    } else if (index !== end) {
      visitors.at(-1)?.paths.push(argument);
    }
  }

  const accounts = visitors.slice(1);
  if (accounts.length === 1 && accounts[0].paths.length === 0) {
    return [{ paths: guest.paths, who: accounts[0].who }];
  }
  const idle = accounts.find(({ paths }) => paths.length === 0);
  if (idle) {
    throw new UserError(`--as ${idle.who ?? ""} has no paths after it.`, {
      hint: "Each --as applies to the paths after it: vitnode check /forum --as leo /settings --as nora /admin",
    });
  }

  return accounts.length > 0 && guest.paths.length === 0 ? accounts : visitors;
};
