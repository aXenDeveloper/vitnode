/** Bytes per protected file, with room in the request envelope for multipart fields. */
export const MAX_MATERIAL_SIZE = 8 * 1024 * 1024;
export const MATERIAL_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "video/mp4",
  "audio/mpeg",
] as const;
export interface MaterialInfo {
  id: number;
  name: string;
  mime: string;
  size: number;
  lessonId: string;
}
export interface Library {
  version: number;
  latest: number;
  lessons: { id: string; title: string }[];
  files: MaterialInfo[];
}
