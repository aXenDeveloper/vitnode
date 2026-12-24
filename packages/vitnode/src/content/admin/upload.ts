import type { ContentFileDescriptor } from "@vitnode/api/content/files";
import type { FileRejectionReason } from "@vitnode/api/lib/file-constraints";

import {
  contentFileRejectionReason,
  zodContentFileDescriptor,
} from "@vitnode/api/content/files";

import type { ContentFormSpec } from "./spec";

import { rawApiFetch } from "../../lib/fetcher/raw";

export const contentUploadPath = (
  spec: Pick<ContentFormSpec, "permissionModule">,
  field: string,
): { module: string; path: string } => ({
  module: `content/${spec.permissionModule}`,
  path: `/uploads/${field}`,
});

/** A refused upload, as the route reports it. */
export interface ContentUploadRejection {
  code: string;
  message: string;
  /**
   * The rule that refused it, for the three codes the uploader words itself from
   * the field's own limits. Absent for everything else, where the server's own
   * message is shown.
   */
  reason?: FileRejectionReason;
}

export class ContentUploadError extends Error {
  constructor({ code, message, reason }: ContentUploadRejection) {
    super(message);

    this.name = "ContentUploadError";
    this.code = code;
    this.reason = reason;
  }

  readonly code: string;
  readonly reason: FileRejectionReason | undefined;
}

/** Long enough for any message the API writes, short enough not to be a page. */
const MAX_MESSAGE_LENGTH = 400;

const clamp = (value: string): string =>
  value.length > MAX_MESSAGE_LENGTH
    ? `${value.slice(0, MAX_MESSAGE_LENGTH).trimEnd()}…`
    : value;

/**
 * The message when the body said nothing usable. A `413` comes from the platform
 * (a proxy, a serverless limit) before the route's own `maxBytes` check runs.
 */
const fromStatus = (status: number): string => {
  if (status === 413) {
    return "That file was rejected as too large before it reached the server. It may be over the hosting platform's own upload limit.";
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to upload here.";
  }
  if (status === 404) {
    return "This content type has no upload route. Rebuild the plugin and try again.";
  }
  if (status >= 500) {
    return `The server could not store the file (HTTP ${status}). Check the storage adapter configuration.`;
  }

  return `The upload was refused (HTTP ${status}).`;
};

/**
 * Reads the reason out of a failed upload, which can answer in three shapes:
 *
 * 1. **JSON `{ code, message }`** from the generated route, or `{ error }` from
 *    the core error middleware.
 * 2. **Plain text**, how Hono renders an `HTTPException` from a guard outside
 *    the route's body: rate limiting, CSRF, the admin session gate.
 * 3. **The status** alone, for a proxy's HTML error page or an empty body.
 */
const readRejection = async (
  response: Response,
): Promise<ContentUploadRejection> => {
  const raw = await response.text().catch(() => "");
  const fallback = { code: `HTTP_${response.status}` };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object") {
      const body = parsed as {
        code?: unknown;
        error?: unknown;
        message?: unknown;
      };
      const message =
        typeof body.message === "string" && body.message !== ""
          ? body.message
          : typeof body.error === "string" && body.error !== ""
            ? body.error
            : null;

      if (message !== null) {
        const code = typeof body.code === "string" ? body.code : fallback.code;
        const reason = contentFileRejectionReason(code);

        return {
          code,
          message: clamp(message),
          ...(reason === undefined ? {} : { reason }),
        };
      }
    }
  } catch {
    // Not JSON: read as text below.
  }

  const text = raw.trim();
  // An HTML error page comes from a proxy, not the API: don't show its markup.
  if (text !== "" && !text.startsWith("<") && text.length < 2000) {
    return { ...fallback, message: clamp(text) };
  }

  return { ...fallback, message: fromStatus(response.status) };
};

/**
 * Uploads one file for one `file` field and returns its descriptor.
 *
 * **This is the only path binary data takes**: a `multipart/form-data` `POST` to
 * the generated API route. The content mutation that follows is JSON carrying
 * the identifier this returns.
 *
 * @throws {@link ContentUploadError} with the reason the server gave.
 */
export const uploadContentFile = async ({
  field,
  file,
  spec,
}: {
  field: string;
  file: File;
  spec: Pick<ContentFormSpec, "permissionModule" | "pluginId">;
}): Promise<ContentFileDescriptor> => {
  const formData = new FormData();
  formData.append("file", file);

  let response: Response;
  try {
    response = await rawApiFetch({
      ...contentUploadPath(spec, field),
      formData,
      method: "post",
      options: { credentials: "include" },
      pluginId: spec.pluginId,
      prefixPath: "/admin",
    });
  } catch (error) {
    // `rawApiFetch` throws on a 500, with the URL and then, after a newline, the
    // response body in its message. Only the body is worth showing.
    const detail =
      error instanceof Error ? error.message.split("\n").pop() : "";

    throw new ContentUploadError({
      code: "HTTP_500",
      message:
        detail !== undefined && detail.trim() !== ""
          ? clamp(detail.trim())
          : fromStatus(500),
    });
  }

  if (!response.ok) throw new ContentUploadError(await readRejection(response));

  return zodContentFileDescriptor.parse(await response.json());
};
