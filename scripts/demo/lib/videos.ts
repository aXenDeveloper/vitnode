import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Client } from "./client";

import { MEMBER_EDITOR_UPLOAD } from "./images";

/**
 * Short clips the demo posts can play, by key. Each is downloaded once into
 * `.cache/videos` and uploaded as the member who posts it, like a video picked
 * in the editor. Every clip here is under 20 MB, the editor's video limit, and
 * its license is in `credit`, which the post shows.
 */
export const DEMO_VIDEOS = {
  // Scott Schiller, CC BY 2.0, via Wikimedia Commons:
  // https://commons.wikimedia.org/wiki/File:Sunday_Morning_Espresso_Routine_-_Grind_%2B_distribute_%2B_tamp_%2B_extraction_(15-Second_Abridged_Version).webm
  espressoRoutine: {
    credit: "Scott Schiller, CC BY 2.0",
    file: "espresso-routine.webm",
    mimeType: "video/webm",
    url: "https://upload.wikimedia.org/wikipedia/commons/8/83/Sunday_Morning_Espresso_Routine_-_Grind_%2B_distribute_%2B_tamp_%2B_extraction_%2815-Second_Abridged_Version%29.webm",
  },
} as const;

export type DemoVideoKey = keyof typeof DEMO_VIDEOS;

export const isDemoVideoKey = (key: string): key is DemoVideoKey =>
  Object.hasOwn(DEMO_VIDEOS, key);

/** Attrs of an editor `video` node. */
export interface DemoVideoAttrs {
  fileId?: number;
  mimeType: string;
  name: string;
  size?: number;
  src: string;
}

/**
 * Downloads and uploads demo videos. When the upload is refused (no storage
 * adapter, or a role without videos), it links the clip by URL instead, once
 * warned, so the posts still play it.
 */
export class DemoVideoStore {
  private readonly bytes = new Map<DemoVideoKey, Promise<null | Uint8Array>>();
  private uploadError: null | string = null;

  constructor(
    private readonly cacheDir: string,
    private readonly log: (line: string) => void,
  ) {}

  /** Whether uploads failed and videos are linked by URL instead. */
  get linked(): boolean {
    return this.uploadError !== null;
  }

  private async download(key: DemoVideoKey): Promise<null | Uint8Array> {
    const cached = this.bytes.get(key);
    if (cached) return await cached;

    const load = async () => {
      const file = join(this.cacheDir, DEMO_VIDEOS[key].file);
      try {
        return new Uint8Array(await readFile(file));
      } catch {
        // not cached yet
      }
      try {
        const response = await fetch(DEMO_VIDEOS[key].url, {
          // Wikimedia refuses requests without a descriptive User-Agent.
          headers: { "User-Agent": "VitNodeDemoSeed/1.0 (demo data script)" },
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
        const data = new Uint8Array(await response.arrayBuffer());
        await mkdir(this.cacheDir, { recursive: true });
        await writeFile(file, data);

        return data;
      } catch (error) {
        this.log(
          `video "${key}" could not be downloaded (${error instanceof Error ? error.message : String(error)}): linking it by URL`,
        );

        return null;
      }
    };
    const promise = load();
    this.bytes.set(key, promise);

    return await promise;
  }

  /**
   * The video node attrs for `key`, uploaded as `client`'s member for a post
   * of `contentType`, or linked by URL when that cannot be done. `route` as
   * in `DemoImageStore.prepare`.
   */
  async prepare(
    client: Client,
    key: DemoVideoKey,
    name: string,
    contentType: string,
    route: string = MEMBER_EDITOR_UPLOAD,
  ): Promise<DemoVideoAttrs> {
    const video = DEMO_VIDEOS[key];
    const linked: DemoVideoAttrs = {
      mimeType: video.mimeType,
      name,
      src: video.url,
    };
    const data = this.uploadError === null ? await this.download(key) : null;
    if (!data) return linked;

    const form = new FormData();
    form.set("contentType", contentType);
    form.set(
      "file",
      new File([new Uint8Array(data)], video.file, { type: video.mimeType }),
    );
    const result = await client.request<{
      id: number;
      size: number;
      url: string;
    }>(route, { form, method: "POST" });
    if (result.ok) {
      return {
        fileId: result.data.id,
        mimeType: video.mimeType,
        name,
        size: result.data.size,
        src: result.data.url,
      };
    }

    this.uploadError = `${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}`;
    this.log(
      `video upload failed (${this.uploadError}). ${result.status === 403 ? "The member role does not allow videos" : "Check the storage adapter"}; linking the clips by URL instead.`,
    );

    return linked;
  }
}
