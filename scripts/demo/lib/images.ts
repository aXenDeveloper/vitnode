import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Client } from "./client";

import { api, CORE_PLUGIN } from "./client";

/**
 * Photos the demo posts can show, by key. They come from Unsplash, under the
 * Unsplash License (free to use, no permission needed); each is downloaded
 * once into `.cache/images` and uploaded as the member who posts it, like a
 * photo picked in the editor.
 */
export const DEMO_IMAGES = {
  beansBowl: "1587734195503-904fca47e0e9",
  beansPile: "1580933073521-dc49ac0d4e6a",
  cafe: "1453614512568-c4024d13c247",
  cappuccino: "1506372023823-741c83b836fe",
  espressoGlass: "1610889556528-9a770e32642f",
  icedCoffee: "1461023058943-07fcbe16d735",
  latteArtPour: "1541167760496-1628856ab772",
  latteRosetta: "1572442388796-11668a67e53d",
  mugOnSaucer: "1485808191679-5f86510681a2",
  portafilter: "1511920170033-f8396924c348",
  pourOverStation: "1442512595331-e89e73853f31",
} as const;

export type DemoImageKey = keyof typeof DEMO_IMAGES;

export const isDemoImageKey = (key: string): key is DemoImageKey =>
  Object.hasOwn(DEMO_IMAGES, key);

/** Attrs of an editor `image` node. */
export interface DemoImageAttrs {
  alt: string;
  fileId?: number;
  naturalHeight?: number;
  naturalWidth?: number;
  src: string;
}

const sourceUrl = (key: DemoImageKey) =>
  `https://images.unsplash.com/photo-${DEMO_IMAGES[key]}?w=1600&q=80&fm=jpg&fit=max`;

/** Width and height from a JPEG's first frame header, if it has one. */
const jpegSize = (
  bytes: Uint8Array,
): null | { height: number; width: number } => {
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    // SOF0-SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      return {
        height: ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0),
        width: ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0),
      };
    }
    at += 2 + length;
  }

  return null;
};

/**
 * Downloads and uploads demo photos. When the install cannot store files
 * (no storage adapter, or one that refuses), it links the photo by URL
 * instead, once warned, so the posts still show it.
 */
export class DemoImageStore {
  private readonly bytes = new Map<DemoImageKey, Promise<null | Uint8Array>>();
  private storageError: null | string = null;

  constructor(
    private readonly cacheDir: string,
    private readonly log: (line: string) => void,
  ) {}

  /** Whether uploads failed and images are linked by URL instead. */
  get linked(): boolean {
    return this.storageError !== null;
  }

  private async download(key: DemoImageKey): Promise<null | Uint8Array> {
    const cached = this.bytes.get(key);
    if (cached) return await cached;

    const load = async () => {
      const file = join(this.cacheDir, `${DEMO_IMAGES[key]}.jpg`);
      try {
        return new Uint8Array(await readFile(file));
      } catch {
        // not cached yet
      }
      try {
        const response = await fetch(sourceUrl(key), {
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
        const data = new Uint8Array(await response.arrayBuffer());
        await mkdir(this.cacheDir, { recursive: true });
        await writeFile(file, data);

        return data;
      } catch (error) {
        this.log(
          `image "${key}" could not be downloaded (${error instanceof Error ? error.message : String(error)}): posting without it`,
        );

        return null;
      }
    };
    const promise = load();
    this.bytes.set(key, promise);

    return await promise;
  }

  /**
   * The image node attrs for `key`, uploaded as `client`'s member for a post
   * of `contentType`. `null` when the photo cannot be had at all.
   */
  async prepare(
    client: Client,
    key: DemoImageKey,
    alt: string,
    contentType: string,
  ): Promise<DemoImageAttrs | null> {
    const data = await this.download(key);
    if (!data) return null;
    const size = jpegSize(data);
    const natural = size
      ? { naturalHeight: size.height, naturalWidth: size.width }
      : {};

    if (this.storageError === null) {
      const form = new FormData();
      form.set("contentType", contentType);
      form.set(
        "file",
        new File([new Uint8Array(data)], `${key}.jpg`, { type: "image/jpeg" }),
      );
      const result = await client.request<{
        height: null | number;
        id: number;
        url: string;
        width: null | number;
      }>(api(CORE_PLUGIN, "/users/files/editor"), {
        form,
        method: "POST",
      });
      if (result.ok) {
        return {
          alt,
          fileId: result.data.id,
          src: result.data.url,
          ...(result.data.width && result.data.height
            ? {
                naturalHeight: result.data.height,
                naturalWidth: result.data.width,
              }
            : natural),
        };
      }
      this.storageError = `${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}`;
      this.log(
        `image upload failed (${this.storageError}). Check the storage adapter; linking the photos by URL instead.`,
      );
    }

    return { alt, src: sourceUrl(key), ...natural };
  }
}
