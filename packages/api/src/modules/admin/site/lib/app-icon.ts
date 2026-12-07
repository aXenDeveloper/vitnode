import type { Context } from "hono";

import { isPng, readImageSize } from "@/lib/image-size";
import {
  SITE_APP_ICON_SOURCE,
  SITE_SETTINGS_FOLDER,
  SITE_SETTINGS_UPLOAD_LIMITS,
} from "@/lib/site-settings";

import type { SiteSettingsAdminImage } from "../general.schema";

import { adminImageOf } from "./images";

/** A generated icon that is not what the AdminCP promised to send. */
export class AppIconRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AppIconRejected";
  }
}

/**
 * Checks one generated icon by its bytes: a PNG, exactly `size` pixels
 * square, within the byte limit. Pure; exported for tests.
 *
 * @throws {AppIconRejected}
 */
export const assertAppIconBytes = (bytes: Uint8Array, size: 192 | 512) => {
  const maxBytes = SITE_SETTINGS_UPLOAD_LIMITS.appIconMaxBytes[size];
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    throw new AppIconRejected(
      `The ${size}px icon must be between 1 byte and ${maxBytes / 1024} KB.`,
    );
  }
  if (!isPng(bytes)) {
    throw new AppIconRejected(`The ${size}px icon is not a PNG image.`);
  }
  const dimensions = readImageSize(bytes);
  if (dimensions?.width !== size || dimensions.height !== size) {
    throw new AppIconRejected(
      `The ${size}px icon must be exactly ${size}x${size} pixels.`,
    );
  }
};

/**
 * Validates both icon sizes, then stores them as public PNGs exactly as sent.
 * Both or neither: they upload together, and when one fails to store, the
 * other is removed.
 *
 * Generated in the browser rather than here because resizing needs `sharp`,
 * a native module Cloudflare Workers cannot load - so the same path works on
 * every runtime, and the server only has to check what it receives.
 *
 * @throws {AppIconRejected} When either file is not a PNG of the exact size.
 */
export const storeSiteAppIcons = async (
  c: Context,
  {
    icon192,
    icon512,
    userId,
  }: { icon192: File; icon512: File; userId: number },
): Promise<{
  icon192: SiteSettingsAdminImage;
  icon512: SiteSettingsAdminImage;
}> => {
  const files = [
    { file: icon192, size: 192 as const },
    { file: icon512, size: 512 as const },
  ];
  const checked = await Promise.all(
    files.map(async ({ file, size }) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      assertAppIconBytes(bytes, size);

      return { bytes, size };
    }),
  );

  const storage = c.get("storage");
  const settled = await Promise.allSettled(
    checked.map(async ({ bytes, size }) => {
      const metadata = {
        height: size,
        source: SITE_APP_ICON_SOURCE,
        width: size,
      };
      const result = await storage.upload({
        allowedMimeTypes: ["image/png"],
        file: new File([bytes], `app-icon-${size}.png`, { type: "image/png" }),
        folder: SITE_SETTINGS_FOLDER,
        keepFormat: true,
        maxBytes: SITE_SETTINGS_UPLOAD_LIMITS.appIconMaxBytes[size],
        metadata,
        userId,
      });

      return adminImageOf(c, {
        id: result.id,
        key: result.key,
        metadata,
        mimeType: result.mimeType,
        name: result.name,
        size: result.size,
        visibility: "public",
      });
    }),
  );
  const stored = settled.flatMap(result =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const [icon192Image, icon512Image] = stored;
  if (stored.length === settled.length && icon192Image && icon512Image) {
    return { icon192: icon192Image, icon512: icon512Image };
  }

  // Both or neither: drop whichever one did store.
  await Promise.all(
    stored.map(async image =>
      storage.deleteFile(image.id).catch(() => undefined),
    ),
  );
  const failed = settled.find(result => result.status === "rejected");
  throw failed?.status === "rejected"
    ? failed.reason
    : new Error("The icons were not stored.");
};
