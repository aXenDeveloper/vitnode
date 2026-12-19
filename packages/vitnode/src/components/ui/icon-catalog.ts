const buildCatalog = async () => {
  const [{ canonicalIconName }, { terms }] = await Promise.all([
    import("./icon-source"),
    import("../../icon-data/_terms"),
  ]);
  const names = Object.keys(terms).sort();
  const keywords = new Map(names.map(name => [name, name + " " + terms[name]]));

  return {
    names,
    canonicalIconName,
    // Preserve the caller's IDs for restricted lists, e.g. saved menu IDs.
    allowed: (ids: readonly string[]) =>
      [...new Set(ids)]
        .filter(name => canonicalIconName(name) !== undefined)
        .sort(),
    matches: (name: string, words: string[]) => {
      const canonical = canonicalIconName(name);
      const text = canonical && keywords.get(canonical);
      return words.every(word => name.includes(word) || text?.includes(word));
    },
  };
};

let catalog: ReturnType<typeof buildCatalog> | undefined;

// oxlint-disable-next-line typescript/promise-function-async
export const loadPhosphorIconCatalog = () => (catalog ??= buildCatalog());
