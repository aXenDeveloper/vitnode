import { SITE_SETTINGS_APP_ICON_SIZES } from "@vitnode/api/lib/site-settings";

/** Why an app icon could not be generated, as a key under `app_icon.errors`. */
export type AppIconError = "decode" | "tainted";

export class AppIconGenerationError extends Error {
  constructor(reason: AppIconError) {
    super(`App icon generation failed: ${reason}`);
    this.name = "AppIconGenerationError";
    this.reason = reason;
  }

  readonly reason: AppIconError;
}

/** The square a source is cut to: its centre, as large as fits. */
export const centerSquare = (
  width: number,
  height: number,
): { size: number; x: number; y: number } => {
  const size = Math.min(width, height);

  return {
    size,
    x: Math.round((width - size) / 2),
    y: Math.round((height - size) / 2),
  };
};

const loadImage = async (src: string, crossOrigin: boolean) =>
  await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (crossOrigin) image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.addEventListener("load", () => {
      resolve(image);
    });
    image.addEventListener("error", () => {
      reject(new AppIconGenerationError("decode"));
    });
    image.src = src;
  });

const toPng = async (canvas: HTMLCanvasElement) =>
  await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new AppIconGenerationError("decode"));
      }, "image/png");
    } catch {
      // A cross-origin image without CORS taints the canvas.
      reject(new AppIconGenerationError("tainted"));
    }
  });

/** What {@link generateAppIcons} made, and what the admin should know. */
export interface GeneratedAppIcons {
  /** The source was not square, so its centre was used. */
  cropped: boolean;
  icon192: Blob;
  icon512: Blob;
  /** The source is smaller than 512px, so the large icon is upscaled. */
  upscaled: boolean;
}

/**
 * Draws the 192x192 and 512x512 PNG app icons from one image - a picked file
 * or a library image URL - in the browser, so the API needs no image library
 * on any runtime; it checks the bytes it receives. A non-square source is
 * cut to its centre. Browser-only.
 *
 * @throws {AppIconGenerationError} When the image cannot be decoded, or a
 * cross-origin image cannot be read back.
 */
export const generateAppIcons = async (
  source: Blob | string,
): Promise<GeneratedAppIcons> => {
  const objectUrl =
    typeof source === "string" ? null : URL.createObjectURL(source);
  try {
    const image = await loadImage(
      objectUrl ?? (source as string),
      objectUrl === null,
    );
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new AppIconGenerationError("decode");
    const square = centerSquare(width, height);
    const [small, large] = await Promise.all(
      SITE_SETTINGS_APP_ICON_SIZES.map(async size => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        if (!context) throw new AppIconGenerationError("decode");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(
          image,
          square.x,
          square.y,
          square.size,
          square.size,
          0,
          0,
          size,
          size,
        );

        return await toPng(canvas);
      }),
    );
    if (!small || !large) throw new AppIconGenerationError("decode");

    return {
      cropped: width !== height,
      icon192: small,
      icon512: large,
      upscaled: square.size < 512,
    };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
};
