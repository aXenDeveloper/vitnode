import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { api, CORE_PLUGIN } from "./lib/client";
import { defineDemoModule } from "./types";

const path = api(CORE_PLUGIN, "/admin/files/media");
type Result = { id: number };
type MediaState = { files: number[]; folders: number[] };
type Grants = {
  upload: boolean;
  folders: boolean;
  rename: boolean;
  replace: boolean;
  remove: boolean;
  purge: boolean;
};

const brand = async (name: string) => {
  const url = new URL("../../apps/web/public/brand/" + name, import.meta.url);
  return new File([new Uint8Array(await readFile(url))], name, {
    type: "image/png",
  });
};

export const mediaDemo = defineDemoModule<MediaState>({
  id: "media",
  path: "/files",
  description: "Folders, tagged photos, favorites, version history and trash",
  initialState: () => ({ files: [], folders: [] }),
  async seed({ admin, images, save, log }, state) {
    const change = (body: object) =>
      admin.send<Result>(path, { method: "POST", body });
    const folder = async (name: string, parentId?: number) => {
      const { id } = await change({ action: "createFolder", name, parentId });
      state.folders.push(id);
      await save();
      return id;
    };
    const upload = async (file: File, folderId: number, replaceId?: number) => {
      const form = new FormData();
      form.set("file", file);
      form.set("folderId", String(folderId));
      // Never tag, replace or clean up an existing duplicate.
      form.set("duplicate", "1");
      if (replaceId) form.set("replaceId", String(replaceId));
      const { id } = await admin.send<Result>(path + "/upload", {
        method: "POST",
        form,
      });
      if (!replaceId) {
        state.files.push(id);
        await save();
      }
      return id;
    };
    const check = await admin.request<{ policy: Grants }>(path);
    const policy = check.data?.policy;
    if (
      !check.ok ||
      !policy?.upload ||
      !policy.folders ||
      !policy.remove ||
      !policy.purge
    ) {
      log("Skipping media. The administrator needs file management access.");
      return;
    }
    const root = await folder("Coffee club · " + randomUUID().slice(0, 8));
    const photos = await folder("Photo shoots", root);
    const social = await folder("Social covers", root);
    const cover = await upload(
      await brand("vitnode-cover-discord-server-960x540.png"),
      social,
    );
    if (policy.replace) {
      await upload(
        await brand("vitnode-cover-discord-server-1920x1080.png"),
        social,
        cover,
      );
    }
    const favorites = [cover];
    const keys = [
      "cafe",
      "latteRosetta",
      "beansBowl",
      "coffeeBag",
      "pourOverStation",
      "cafeGarden",
    ] as const;
    for (const key of keys) {
      const image = await images.file(key);
      if (!image) continue;
      const id = await upload(image, photos);
      if (policy.rename) {
        await change({ action: "tags", id, tags: ["coffee", key] });
      }
      if (key === "latteRosetta") favorites.push(id);
    }
    await change({ action: "favorite", ids: favorites, value: true });
    const draft = await upload(await brand("vitnode-en-1200x630.png"), social);
    await change({ action: "trash", ids: [draft] });
    log("Open Files as the seed administrator to explore Coffee club.");
  },
  async cleanup(admin, state, log) {
    for (const id of state.files) {
      const change = (action: string) =>
        admin.request(path, { method: "POST", body: { action, ids: [id] } });
      const trash = await change("trash");
      if (trash.status === 404) continue;
      // A file already in trash also returns 409. Purge rechecks usage.
      const purge = await change("purge");
      if (!purge.ok && purge.status !== 404) {
        log("Kept media file #" + String(id) + " (in use or unavailable).");
      }
    }
  },
  async cleanupDatabase(sql, state) {
    // A member might have added their own files since seeding.
    for (const id of [...state.folders].reverse()) {
      await sql(
        'DELETE FROM core_media_folders WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM core_files WHERE "mediaFolderId" = $1) AND NOT EXISTS (SELECT 1 FROM core_media_folders WHERE "parentId" = $1)',
        [id],
      );
    }
  },
});
