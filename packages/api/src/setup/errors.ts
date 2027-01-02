/** What keeps a setup from going on, worded for the person running it. */
export class SetupError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SetupError";
  }
}

/** Somebody the file names has no account on the site anymore. */
export class SetupMemberGoneError extends SetupError {
  constructor(name: string) {
    super(`${name} was deleted on the site`);
    this.name = "SetupMemberGoneError";
  }
}
