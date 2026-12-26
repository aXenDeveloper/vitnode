import type { MediaFile } from "@vitnode/api/lib/media-contract";

import { expect, it } from "vitest";

import { editorLibraryFile } from "./library";

const image: MediaFile = {
  id: 1,
  url: "/one.png",
  size: 32768,
  mimeType: "image/png",
  name: "one.png",
  visibility: "public",
  folderId: null,
  userId: 2,
  owner: null,
  pluginId: null,
  dimensions: { width: 120, height: 90 },
  createdAt: "",
  updatedAt: "",
  trashedAt: null,
  favorite: false,
  tags: [],
};

it("checks the active editor's formats and permissions even on existing files", () => {
  const kinds = new Set(["image", "attachment"] as const);
  expect(editorLibraryFile(image, kinds)).toMatchObject({
    id: 1,
    width: 120,
    height: 90,
    kind: "image",
  });
  expect(editorLibraryFile(image, new Set(["video"]))).toBeNull();
  expect(
    editorLibraryFile({ ...image, trashedAt: "2026-01-01" }, kinds),
  ).toBeNull();
  expect(editorLibraryFile({ ...image, size: 1024 ** 3 }, kinds)).toBeNull();
  expect(
    editorLibraryFile({ ...image, mimeType: "application/pdf" }, kinds),
  ).toBeNull();
  expect(
    editorLibraryFile(
      { ...image, mimeType: "application/pdf", name: "one.pdf" },
      kinds,
    ),
  ).toMatchObject({ kind: "attachment", id: 1 });
});
