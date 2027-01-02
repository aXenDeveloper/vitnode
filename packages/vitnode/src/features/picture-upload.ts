const MAX_SIDE = 1600;
/** Below this a picture is sent as it is, unless it is too wide or too high. */
const SMALL_ENOUGH = 1024 * 1024;
const QUALITY = 0.85;

/** The size a picture is sent in: its own, or with its longer side at 1600px. */
export const sentSizeOf = ({
  height,
  width,
}: {
  height: number;
  width: number;
}): { height: number; width: number } => {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));

  return {
    height: Math.max(1, Math.round(height * scale)),
    width: Math.max(1, Math.round(width * scale)),
  };
};

const toBlob = async (
  canvas: HTMLCanvasElement,
  type: string,
): Promise<Blob | null> =>
  await new Promise(resolve => {
    canvas.toBlob(
      // A browser that can’t write the format answers with a PNG.
      blob => resolve(blob?.type === type ? blob : null),
      type,
      QUALITY,
    );
  });

/**
 * A photo as it is worth uploading: a phone’s is scaled down to 1600px and
 * written as WebP, or as JPEG where the browser can’t. Small ones and GIFs,
 * which may move, stay as they are.
 */
export const shrinkPicture = async (file: File): Promise<File> => {
  if (file.type === "image/gif") return file;
  // A format the browser can’t read is for the server to refuse.
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap === null) return file;

  try {
    const { height, width } = sentSizeOf(bitmap);
    if (width === bitmap.width && file.size <= SMALL_ENOUGH) return file;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    let blob = await toBlob(canvas, "image/webp");
    if (blob === null) {
      // JPEG has no transparency and would turn it black.
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      blob = await toBlob(canvas, "image/jpeg");
    }
    if (blob === null || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]*$/, "") || "photo";

    return new File(
      [blob],
      `${name}.${blob.type === "image/webp" ? "webp" : "jpg"}`,
      { type: blob.type },
    );
  } finally {
    bitmap.close();
  }
};
