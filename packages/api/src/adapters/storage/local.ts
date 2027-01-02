import type { MiddlewareHandler } from "hono";

import { createReadStream, mkdirSync } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";
import { Readable } from "node:stream";

import type {
  StorageApiPlugin,
  StorageUploadArgs,
  StorageUploadResult,
} from "@/models/storage";

import { CONFIG } from "@/lib/config";

/** Whether `path` is `folder` or somewhere below it. */
const isInside = (folder: string, path: string): boolean => {
  const way = relative(folder, path);

  return !isAbsolute(way) && way.split(/[\\/]/)[0] !== "..";
};

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * Stores uploads on the API server's disk. For development and single-server
 * installs; use a cloud adapter when the API runs on more than one machine or
 * on an ephemeral filesystem.
 *
 * Give it a `serveStatic` and VitNode serves the public files too. Without one
 * the app mounts the adapter's `static` descriptor in its server entry. Private
 * files (protected attachments) go to `storage/private`, which no static mount
 * reaches - keep it that way. Server-only.
 *
 * @example
 * ```ts
 * import { serveStatic } from "@hono/node-server/serve-static";
 * import { LocalStorageAdapter } from "@vitnode/api/adapters/storage/local";
 *
 * buildApiConfig({
 *   storage: {
 *     adapter: LocalStorageAdapter({
 *       directory: "storage/uploads",
 *       serveStatic,
 *     }),
 *   },
 * });
 * ```
 */
export const LocalStorageAdapter = ({
  baseUrl,
  directory = "public/uploads",
  publicPath = "/api/uploads",
  serveStatic,
}: {
  /** The origin public URLs start with. Defaults to the origin of `VITNODE_API_URL` (the web origin in a Single App). */
  baseUrl?: string;
  /**
   * The folder public files go to, relative to the process's working directory.
   * Defaults to `public/uploads`. Keep it outside `public/` in a Single App:
   * Vite copies that folder into every build.
   */
  directory?: string;
  /** The URL path files are served under. Defaults to `/api/uploads`. */
  publicPath?: string;
  /**
   * `serveStatic` from `@hono/node-server/serve-static` (Node and Bun) or
   * `@hono/bun`. VitNode then serves the files at `publicPath`.
   */
  serveStatic?: (options: {
    rewriteRequestPath: (path: string) => string;
    root: string;
  }) => MiddlewareHandler;
} = {}): StorageApiPlugin => {
  const root = `./${directory.replace(/^\.?\/+|\/+$/g, "")}`;
  const publicFolder = join(process.cwd(), root);
  const privateFolder = join(process.cwd(), "storage", "private");
  if (
    isInside(publicFolder, privateFolder) ||
    isInside(privateFolder, publicFolder)
  ) {
    throw new Error(
      `LocalStorageAdapter: "${directory}" would publish the private files in storage/private. Set \`directory\` to another folder, such as "storage/uploads".`,
    );
  }
  const resolvePrivatePath = (key: string): string =>
    join(process.cwd(), "storage", "private", key);
  const resolvePath = (key: string): string => join(process.cwd(), root, key);
  const getUrl = (key: string): string => {
    const base = (baseUrl ?? CONFIG.api.origin).replace(/\/$/, "");
    const path = publicPath.replace(/^\/|\/$/g, "");

    return `${base}/${path}/${key}`;
  };
  // Route registered on the API app, which already carries the `/api` basePath.
  const mountPath = `${publicPath.replace(/^\/api/, "")}/*`;

  return {
    delete: async (key: string): Promise<void> => {
      await rm(resolvePath(key), { force: true });
    },
    getUrl,
    read: async (key: string, { maxBytes }: { maxBytes: number }) => {
      const filePath = resolvePath(key);
      try {
        const { size } = await stat(filePath);
        if (size > maxBytes) return null;

        return await readFile(filePath);
      } catch {
        return null;
      }
    },
    private: {
      delete: async (key: string): Promise<void> => {
        await rm(resolvePrivatePath(key), { force: true });
      },
      list: async ({ cursor = "", limit, prefix }) => {
        const names = (
          await readdir(resolvePrivatePath(prefix), {
            withFileTypes: true,
          }).catch((error: unknown) => {
            if (isMissing(error)) return [];
            throw error;
          })
        )
          .flatMap(entry => (entry.isFile() ? [entry.name] : []))
          .filter(name => name > cursor)
          .sort((a, b) => (a < b ? -1 : 1));
        const page = names.slice(0, limit);
        const objects = await Promise.all(
          page.map(async name => {
            const key = `${prefix}${name}`;
            try {
              const { mtime, size } = await stat(resolvePrivatePath(key));

              return [{ key, modifiedAt: mtime, size }];
            } catch (error) {
              // Deleted since the folder was read.
              if (isMissing(error)) return [];
              throw error;
            }
          }),
        );

        return {
          cursor: names.length > limit ? (page.at(-1) ?? null) : null,
          objects: objects.flat(),
        };
      },
      read: async (key: string) => {
        const filePath = resolvePrivatePath(key);
        try {
          const { size } = await stat(filePath);

          return {
            body: Readable.toWeb(
              createReadStream(filePath),
            ) as ReadableStream<Uint8Array>,
            size,
          };
        } catch {
          return null;
        }
      },
      upload: async ({ body, key }: StorageUploadArgs) => {
        const filePath = resolvePrivatePath(key);
        await mkdir(dirname(filePath), { recursive: true });
        await writeFile(filePath, body);

        return { key };
      },
    },
    static: {
      ...(serveStatic
        ? {
            createHandler: () => {
              // `serveStatic` warns about a root that is not there yet.
              mkdirSync(root, { recursive: true });

              return serveStatic({
                rewriteRequestPath: path =>
                  path.startsWith(publicPath)
                    ? path.slice(publicPath.length)
                    : path,
                root,
              });
            },
          }
        : {}),
      mountPath,
      root,
      stripPrefix: publicPath,
    },
    upload: async ({
      body,
      key,
    }: StorageUploadArgs): Promise<StorageUploadResult> => {
      const filePath = resolvePath(key);
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, body);

      return { key, url: getUrl(key) };
    },
  };
};
