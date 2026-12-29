import type { Nitro } from "nitro/types";

const ASSETS = "#nitro/virtual/public-assets";

// Cloudflare serves the bytes, headers and cache validators. The Worker only
// needs membership checks. Keep Nitro's original data export for consumers of
// getAsset/readAsset so the bundler drops it only when nobody needs metadata.
export const compactWorkerAssets = (api: string, data: string): string => {
  const bases = /^export const publicAssetBases = (\{.*\})$/m.exec(api);
  const manifest = /^export default (\{[\s\S]*\});$/.exec(data.trim());
  const lookup = /export function isPublicAssetURL\([^)]*\) \{[^}]*\}/.exec(
    api,
  );
  if (
    !bases ||
    !manifest ||
    !lookup ||
    !lookup[0].includes("!!assets[") ||
    !lookup[0].includes("isPublicAssetBaseURL(id)")
  ) {
    return api;
  }

  // Fall back to the original module if Nitro changes its generated format.
  let paths: string[];
  let prefixes: string[];
  try {
    paths = Object.keys(JSON.parse(manifest[1]) as object);
    prefixes = Object.keys(JSON.parse(bases[1]) as object);
  } catch {
    return api;
  }

  const entries = paths.filter(
    path =>
      // /assets/ already matches every child, but /assets can independently
      // resolve to /assets/index.html through Nitro's directory fallback.
      !prefixes.some(
        prefix => path.startsWith(prefix) && path !== prefix + "index.html",
      ),
  );
  const index = Object.fromEntries(entries.map(path => [path, 1]));
  return (
    `const assetPaths = ${JSON.stringify(index)};\n` +
    api.replace(lookup[0], lookup[0].replaceAll("!!assets[", "!!assetPaths["))
  );
};

export const configureWorkerAssets = (nitro: Nitro) => {
  nitro.hooks.hook("build:config", () => {
    const api = nitro.vfs.get(ASSETS);
    const data = nitro.vfs.get(ASSETS + "-data");
    if (!api || !data) return;

    // Both modules use the same snapshot. Nitro hashes every file to
    // generate it, so render the data only once per production build.
    const renderApi = api.render;
    const renderData = data.render;
    let snapshot: ReturnType<typeof renderData> | undefined;
    data.render = async () => await (snapshot ??= renderData());
    api.render = async () => {
      const [source, assets] = await Promise.all([renderApi(), data.render()]);
      return compactWorkerAssets(source, assets);
    };
  });
};
