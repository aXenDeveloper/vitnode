export interface SetupReportAccount {
  email: string;
  name: string;
  role?: "administrator";
}

/** What a run did, for the summary the command prints. */
export class SetupReport {
  /** Accounts this run created. */
  readonly accounts: SetupReportAccount[] = [];
  readonly created = new Map<string, number>();
  readonly existing = new Map<string, number>();
  readonly links: { label: string; path: string }[] = [];
  /** What a later run could not add, and why. */
  readonly skipped: string[] = [];
  /** Changes worth a line of their own, such as who moderates now. */
  readonly notes: string[] = [];

  account(account: SetupReportAccount): void {
    this.accounts.push(account);
  }

  link(label: string, path: string): void {
    this.links.push({ label, path });
  }

  note(line: string): void {
    this.notes.push(line);
  }

  skip(reason: string): void {
    this.skipped.push(reason);
  }

  record(noun: string, state: "created" | "existing"): void {
    this[state].set(noun, (this[state].get(noun) ?? 0) + 1);
  }
}
