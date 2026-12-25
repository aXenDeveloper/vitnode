import type { Locator, Page } from "@playwright/test";

import { commentsOf } from "./pages.ts";
import { type Account, type ApiClient, CORE, FORUM } from "./site.ts";

interface StoredFile {
  id: number;
  mimeType: string;
  name: string;
  size: number;
  url: string;
}

interface StoredComment {
  id: number;
  values: { body: { content: unknown[]; type: string } };
  version: number;
}

/** The smallest PDF a reader opens, with a line that makes it this one. */
export const pdfOf = (line: string): Buffer =>
  Buffer.from(
    [
      "%PDF-1.4",
      `% ${line}`,
      "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
      "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
      "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>endobj",
      "trailer<</Root 1 0 R>>",
      "%%EOF",
      "",
    ].join("\n"),
  );

/** Changes the role every new member gets. */
export const changeMemberRole = async (
  admin: ApiClient,
  changes: Record<string, unknown>,
): Promise<void> => {
  const { edges } = await admin.send<{
    edges: { default: boolean; id: number }[];
  }>("GET", `${CORE}/admin/roles/list`);
  const role = edges.find(edge => edge.default);
  if (!role) throw new Error("Prerequisite failed: no default role");
  await admin.send("PATCH", `${CORE}/admin/roles/${String(role.id)}`, changes);
};

/**
 * Uploads a file as the author of a comment and puts it at the end of what
 * they wrote. The forum's own editor has no button for files.
 */
export const attachToComment = async (
  { api }: Account,
  comment: number,
  file: { buffer: Buffer; mimeType: string; name: string },
): Promise<void> => {
  const path = `${FORUM}/content/comments/${String(comment)}`;
  const upload = await api.context.post(`${CORE}/users/files/editor`, {
    multipart: { contentType: "forum.comment", file },
  });
  if (!upload.ok()) {
    throw new Error(
      `Prerequisite failed: upload -> ${String(upload.status())} ${await upload.text()}`,
    );
  }
  const { id, mimeType, name, size, url } = (await upload.json()) as StoredFile;
  const { values, version } = await api.send<StoredComment>(
    "GET",
    `${path}/edit`,
  );
  const attachment = {
    attrs: { fileId: id, mimeType, name, size, src: url },
    type: "attachment",
  };
  await api.send("PATCH", path, {
    expectedVersion: version,
    values: {
      body: {
        ...values.body,
        content: [...values.body.content, attachment],
      },
    },
  });
};

/** One comment, by something only it says. */
export const commentWith = (page: Page, text: string): Locator =>
  commentsOf(page)
    .getByRole("listitem")
    .filter({ hasText: text })
    .filter({ has: page.getByRole("button", { name: "Share" }) })
    .first();
