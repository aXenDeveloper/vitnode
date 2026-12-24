import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { Client } from "./client";

import { answerOf, api, CORE_PLUGIN } from "./client";

/** Where a member uploads into an editor, like a photo picked on the site. */
export const MEMBER_EDITOR_UPLOAD = api(CORE_PLUGIN, "/users/files/editor");
/** Where an AdminCP session uploads into an editor, every file kind allowed. */
export const ADMIN_EDITOR_UPLOAD = api(CORE_PLUGIN, "/admin/files/editor");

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
  cafeCrowd: "1485182708500-e8f1f318ba72",
  cafeGarden: "1600093463592-8e36ae95ef56",
  coffeeBag: "1559056199-641a0ac8b55e",
  coffeeRoaster: "1511537190424-bbbab87ac5eb",
  cortado: "1559496417-e7f25cb247f3",
  cuppingTable: "1498804103079-a6351b050096",
  espressoFlight: "1525480122447-64809d765ec4",
  flatWhite: "1534687941688-651ccaafbff8",
  grinderDesk: "1611854779393-1b2da9d400fe",
  icedBlack: "1517959105821-eaf2591984ca",
  icedLatte: "1517701604599-bb29b565090c",
  latteCheers: "1495474472287-4d71bcdd2085",
  latteTulip: "1497636577773-f1231844b336",
  pourOverKettle: "1545665225-b23b99e4d45e",
  roastedBeans: "1447933601403-0c6688de566e",
  tangerines: "1541795795328-f073b763494e",
  tastingBoard: "1497935586351-b67a49e012bf",
  teaTray: "1558160074-4d7d8bdf4256",
  // Avatars and profile covers (`people.ts`).
  banana: "1528825871115-3581a5387919",
  beansCloseUp: "1442550528053-c431ecb55509",
  cafeBarNight: "1543007630-9710e4a00a20",
  cafeInterior: "1521017432531-fbd92d768814",
  cappuccinoBurlap: "1587080413959-06b859fb107d",
  cupTopDown: "1514432324607-a09d9b4aefdd",
  cupWithPlant: "1494314671902-399b18174975",
  darkCup: "1516486392848-8b67ef89f113",
  latteGlass: "1570968915860-54d5c301fa9f",
  latteOnBeans: "1512568400610-62da28bc8a13",
  latteWithPlant: "1517256064527-09c73fc73e38",
  moodyCup: "1610632380989-680fe40816c6",
  succulentLattes: "1500353391678-d7b57979d6d2",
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

/** The bytes at `url`, read from `file` when an earlier run saved them there. */
export const downloadOnce = async (
  file: string,
  url: string,
  init: RequestInit,
): Promise<Uint8Array> => {
  try {
    return new Uint8Array(await readFile(file));
  } catch {
    // not cached yet
  }
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  const data = new Uint8Array(await response.arrayBuffer());
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);

  return data;
};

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

  /** The photo as a JPEG `File`, downloaded once and cached; `null` when it cannot be had. */
  async file(key: DemoImageKey): Promise<File | null> {
    const data = await this.download(key);

    return data
      ? new File([new Uint8Array(data)], `${key}.jpg`, { type: "image/jpeg" })
      : null;
  }

  private async download(key: DemoImageKey): Promise<null | Uint8Array> {
    const cached = this.bytes.get(key);
    if (cached) return await cached;

    const load = async () => {
      try {
        return await downloadOnce(
          join(this.cacheDir, `${DEMO_IMAGES[key]}.jpg`),
          sourceUrl(key),
          { signal: AbortSignal.timeout(30_000) },
        );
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
   * of `contentType`. `null` when the photo cannot be had at all. `route` is
   * the upload route: the member's editor, or `ADMIN_EDITOR_UPLOAD` for an
   * AdminCP session.
   */
  async prepare(
    client: Client,
    key: DemoImageKey,
    alt: string,
    contentType: string,
    route: string = MEMBER_EDITOR_UPLOAD,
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
      }>(route, { form, method: "POST" });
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
      this.storageError = answerOf(result);
      this.log(
        `image upload failed (${this.storageError}). Check the storage adapter; linking the photos by URL instead.`,
      );
    }

    return { alt, src: sourceUrl(key), ...natural };
  }
}
