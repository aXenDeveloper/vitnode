import type { MediaFile } from "@vitnode/api/lib/media-contract";

import { zipSync } from "fflate";

import { saveBlob } from "@/lib/save-blob";

/** Never interpret a stored filename as an archive path. Bound client memory on phones. */
export const downloadZip = async (files: MediaFile[]) => {
  const entries: Record<string, Uint8Array> = Object.create(null);
  let remaining = 64 * 1024 * 1024;
  if (
    files.length > 100 ||
    files.reduce((sum, file) => sum + file.size, 0) > remaining
  )
    throw new Error();
  for (const file of files) {
    if (!file.url) throw new Error();
    // One download at a time bounds peak memory.
    const response = await fetch(file.url, {
      credentials: file.visibility === "private" ? "include" : "omit",
    });
    if (
      !response.ok ||
      Number(response.headers.get("content-length")) > remaining
    )
      throw new Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    remaining -= bytes.byteLength;
    if (remaining < 0) throw new Error();
    entries[String(file.id) + "-" + file.name.replaceAll(/[\\/]/gu, "_")] =
      bytes;
  }
  saveBlob(
    new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], {
      type: "application/zip",
    }),
    "media.zip",
  );
};
