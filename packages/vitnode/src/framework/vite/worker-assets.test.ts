import { expect, it } from "vitest";

import { compactWorkerAssets } from "./worker-assets";

const api = `export const publicAssetBases = {"/assets/":{"maxAge":60}}
export function isPublicAssetURL(id = '') {
  return !!assets[id] || isPublicAssetBaseURL(id) ||
    (!!id && !!assets[(id.endsWith('/') ? id : id + '/') + 'index.html'])
}
function isPublicAssetBaseURL(id) { return id.startsWith('/assets/') }
export function getAsset(id) { return assets[id] }`;

const files = {
  "/assets/app.js": { etag: "script" },
  "/assets/index.html": { etag: "directory" },
  "/docs/guide/index.html": { etag: "guide" },
  "/image.png": { etag: "image" },
};

const data = `export default ${JSON.stringify(files)};`;

it("keeps exact files, directory indexes, prefixes and full metadata for explicit reads", async () => {
  const code = compactWorkerAssets(api, data);
  expect(code).not.toContain("/assets/app.js");
  expect(code).not.toContain("etag");
  const source = `const assets = ${JSON.stringify(files)};\n${code}`;
  const url =
    "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  const worker: {
    getAsset: (path: string) => unknown;
    isPublicAssetURL: (path: string) => boolean;
  } = await import(url);
  for (const [path, metadata] of Object.entries(files)) {
    expect(worker.isPublicAssetURL(path)).toBe(true);
    expect(worker.getAsset(path)).toEqual(metadata);
  }
  for (const path of [
    "/assets",
    "/assets/missing",
    "/docs/guide",
    "/docs/guide/",
  ]) {
    expect(worker.isPublicAssetURL(path)).toBe(true);
  }
  for (const path of [
    "/",
    "/asset",
    "/assets2/a",
    "/docs",
    "/image.png/",
    "/api/ws",
  ]) {
    expect(worker.isPublicAssetURL(path)).toBe(false);
  }
});

it("leaves unrecognized virtual module formats unchanged", () => {
  expect(compactWorkerAssets(api, "export default {newFormat: true};")).toBe(
    api,
  );
  expect(compactWorkerAssets(api, "export default {}")).toBe(api);
  expect(compactWorkerAssets("another API", data)).toBe("another API");
});
