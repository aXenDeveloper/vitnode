const isUnsafeSegment = (key: string) =>
  key === "__proto__" || key === "constructor" || key === "prototype";

/** Whether any segment of a dotted message path is one of the unsafe three. */
export const isUnsafeMessagePath = (path: string): boolean =>
  path.split(".").some(isUnsafeSegment);

const defineOwn = (
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void => {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

export const pickMessages = (
  obj: object,
  paths: readonly string[],
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};

  for (const path of paths) {
    if (typeof path !== "string") continue;

    const keys = path.split(".");
    if (keys.some(isUnsafeSegment)) continue;
    let src: Record<string, unknown> = obj as Record<string, unknown>;
    let dest = result;

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      // `hasOwn` rather than `in`: an inherited key is not a message, and
      // following one is how traversal escapes the tree it was given.
      if (!Object.hasOwn(src, key)) break;

      if (i === keys.length - 1) {
        defineOwn(dest, key, src[key]);
        break;
      }

      const nextSrc = src[key];
      // A non-object in the middle of a path means the path is longer than the
      // tree is deep; there is nothing further to copy.
      if (typeof nextSrc !== "object" || nextSrc === null) break;

      if (!Object.hasOwn(dest, key)) defineOwn(dest, key, {});
      const nextDest = dest[key];
      // An earlier path already included the entire branch. Never write into it.
      if (nextDest === nextSrc) break;
      if (typeof nextDest !== "object" || nextDest === null) break;

      dest = nextDest as Record<string, unknown>;
      src = nextSrc as Record<string, unknown>;
    }
  }

  return result;
};
