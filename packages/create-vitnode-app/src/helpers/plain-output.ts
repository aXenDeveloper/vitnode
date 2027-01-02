/**
 * Imported first, for its effect: the color library decides once, when it
 * loads, and would color a log in CI or under `FORCE_COLOR`. Commands started
 * from here inherit it.
 */
if (!process.stdout.isTTY) {
  delete process.env.FORCE_COLOR;
  process.env.NO_COLOR = "1";
}
