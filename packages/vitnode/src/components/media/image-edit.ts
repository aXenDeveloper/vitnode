/** Crop in the rotated coordinate system, positioning the subject at a percentage of the available slack. */
export const cropBox = (
  width: number,
  height: number,
  aspect: number,
  x: number,
  y: number,
  zoom: number,
) => {
  const w = Math.min(width, height * aspect) / zoom;
  const h = w / aspect;
  return { left: ((width - w) * x) / 100, top: ((height - h) * y) / 100, w, h };
};
export interface EditOptions {
  aspect: number;
  angle: number;
  flip: boolean;
  x: number;
  y: number;
  zoom: number;
  width: number;
  quality: number;
  format: string;
}
/** Browser-only. Reject unsupported encoders rather than silently saving PNG under a different extension. */
export const renderEdit = async (
  image: HTMLImageElement,
  settings: EditOptions,
) => {
  const { angle, flip, x, y, zoom, format, quality } = settings;
  const quarter = angle % 180 !== 0;
  const width = quarter ? image.naturalHeight : image.naturalWidth;
  const height = quarter ? image.naturalWidth : image.naturalHeight;
  const aspect = settings.aspect || width / height;
  const { left, top, w, h } = cropBox(width, height, aspect, x, y, zoom);
  const canvas = document.createElement("canvas");
  const scale = Math.min(
    1,
    settings.width / w,
    8192 / h,
    Math.sqrt(16_777_216 / (w * h)),
  );
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  ctx.scale(scale, scale);
  ctx.translate(width / 2 - left, height / 2 - top);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      result =>
        result?.type === format ? resolve(result) : reject(new Error()),
      format,
      quality / 100,
    ),
  );
  return { blob, width: canvas.width, height: canvas.height };
};
