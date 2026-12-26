import { z } from "zod";

/** Library grants are independent of editor attachments. Values are bytes, pixels and days. */
export const mediaDefaults = {
  upload: false,
  folders: false,
  rename: false,
  move: false,
  duplicate: false,
  reuse: true,
  remove: true,
  restore: true,
  purge: false,
  edit: false,
  replace: false,
  uploadFolders: false,
  zip: false,
  ai: false,
  maxBytes: 20 * 1024 * 1024,
  maxFiles: 1000,
  maxFolders: 50,
  maxDepth: 5,
  maxBatch: 20,
  maxDailyBytes: 200 * 1024 * 1024,
  maxDimension: 4096,
  trashDays: 30,
  extensions: [] as string[],
  mimeTypes: [] as string[],
};
export type MediaSettings = typeof mediaDefaults;
const positive = (max: number) => z.number().int().min(1).max(max);
const flag = z.boolean();
export const mediaSettingsSchema = z
  .object({
    upload: flag,
    folders: flag,
    rename: flag,
    move: flag,
    duplicate: flag,
    reuse: flag,
    remove: flag,
    restore: flag,
    purge: flag,
    edit: flag,
    replace: flag,
    uploadFolders: flag,
    zip: flag,
    ai: flag,
    maxBytes: positive(2147483647),
    maxFiles: positive(1000000),
    maxFolders: positive(10000),
    maxDepth: positive(32),
    maxBatch: positive(250),
    maxDailyBytes: positive(1024 ** 4),
    maxDimension: positive(65536),
    trashDays: positive(365),
    extensions: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^\.[a-z0-9]{1,16}$/),
      )
      .max(100),
    mimeTypes: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/)
          .max(128),
      )
      .max(100),
  })
  .strict();
