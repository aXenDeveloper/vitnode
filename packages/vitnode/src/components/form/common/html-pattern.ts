// Browsers compile `pattern` with the `v` flag, which rejects some regexes Zod
// emits (its email regex has an unescaped `-` in a class). An invalid pattern
// is ignored with a console error, and Zod still validates, so drop it.
export const htmlPatternOrUndefined = (value: unknown) => {
  if (typeof value !== "string") return undefined;

  try {
    new RegExp(`^(?:${value})$`, "v");

    return value;
  } catch {
    return undefined;
  }
};
