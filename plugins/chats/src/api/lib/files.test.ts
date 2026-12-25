import { core_files } from "@vitnode/api/database/files";
import { describe, expect, it } from "vitest";

import { chats_files } from "@/database/messages";
import {
  createWorld,
  refusalOf,
  VIEWER,
  type WorldOptions,
} from "@/tests/world";

import {
  assertCanAttach,
  type ChatFileRow,
  claimFiles,
  detectFileKind,
  storeChatFile,
  toChatFile,
} from "./files";

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d,
]);
const PDF = Buffer.from("%PDF-1.7\n");
const zip = (...entries: string[]) =>
  Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from(entries.join("\n")),
  ]);
const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const HTML = Buffer.from("<script>alert(1)</script>");
const EXE = Buffer.from("MZ\x90\0");

describe("detectFileKind", () => {
  it.each([
    ["a picture", "a.png", "image/png", PNG, "image"],
    ["a PDF", "a.pdf", "application/pdf", PDF, "document"],
    ["an archive", "a.zip", "application/zip", zip("a.txt"), "archive"],
    [
      "a Word file",
      "a.docx",
      DOCX_TYPE,
      zip("[Content_Types].xml", "word/document.xml"),
      "document",
    ],
    ["a page called a picture", "a.png", "image/png", HTML, null],
    ["a PDF called a picture", "a.png", "image/png", PDF, null],
    ["a program called a PDF", "a.pdf", "application/pdf", EXE, null],
    ["a program with a PDF's type", "a.exe", "application/pdf", PDF, null],
    ["an archive called a Word file", "a.docx", DOCX_TYPE, zip("a.txt"), null],
    ["an SVG", "a.svg", "image/svg+xml", Buffer.from("<svg/>"), null],
    ["a page", "a.html", "text/html", HTML, null],
  ])("answers for %s", (_, name, type, bytes, kind) => {
    expect(detectFileKind({ name, type }, bytes)).toBe(kind);
  });
});

const picture = (name = "a.png", bytes: Uint8Array = PNG) =>
  new File([new Uint8Array(bytes)], name, { type: "image/png" });

const store = async (file: File, options: WorldOptions = {}) => {
  const world = createWorld(options);
  const refusal = await refusalOf(async () => {
    await storeChatFile(world.c, await world.access(), file);
  });

  return { refusal, upload: world.upload };
};

describe("storeChatFile", () => {
  it("stores the file privately, out of the AdminCP's and AI's reach", async () => {
    const { refusal, upload } = await store(picture());

    expect(refusal).toBeNull();
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        confidential: true,
        userId: VIEWER.id,
        visibility: "private",
      }),
    );
  });

  it.each([
    ["../../etc/cat.png", "cat.png"],
    ["C:\\temp\\cat.png", "cat.png"],
    ["gpj\u202egnp.png", "gpjgnp.png"],
    ["cat\r\nSet-Cookie: a.png", "catSet-Cookie: a.png"],
    [`${"a".repeat(300)}.png`, `${"a".repeat(196)}.png`],
  ])("cleans the name %j", async (name, expected) => {
    const { upload } = await store(picture(name));

    expect(upload.mock.calls[0][0].file.name).toBe(expected);
  });

  it.each<[string, File, WorldOptions, object]>([
    [
      "files are off",
      picture(),
      { settings: { filesEnabled: false } },
      { code: "feature_off" },
    ],
    [
      "files are off in the global chat",
      picture(),
      { kind: "global", settings: { globalEnabled: true } },
      { code: "feature_off" },
    ],
    [
      "their role may not",
      picture(),
      { roles: { viewer: { "files.upload": false } } },
      { code: "not_allowed" },
    ],
    [
      "it is over their role's size",
      picture("a.png", new Uint8Array(1024 * 1024 + 1)),
      { roles: { viewer: { "files.max_size": 1 } } },
      { code: "file_too_large", limit: 1, status: 413 },
    ],
    [
      "none of their roles may upload files",
      picture(),
      { uploads: { allowUploadFiles: false } },
      { code: "not_allowed" },
    ],
    [
      "it is over what their role lets one message hold",
      picture("a.png", new Uint8Array(1024 * 512 + 1)),
      { uploads: { maxStorageForSubmit: 512 } },
      { code: "files_too_large", limit: 0.5, status: 413 },
    ],
    [
      "their storage has no room for it",
      picture("a.png"),
      {
        tables: [[core_files, [{ total: 10 * 1024 }]]],
        uploads: { totalMaxStorage: 10 },
      },
      { code: "storage_full", status: 403 },
    ],
    [
      "it is empty",
      picture("a.png", new Uint8Array()),
      {},
      { code: "file_type", status: 415 },
    ],
    [
      "its bytes are not its type",
      picture("a.png", HTML),
      {},
      { code: "file_type" },
    ],
    [
      "the site does not take its kind",
      picture(),
      { settings: { fileKinds: ["document"] } },
      { code: "file_type" },
    ],
    [
      "they left too many unsent",
      picture(),
      { tables: [[chats_files, [{ value: 20 }]]] },
      { code: "too_many_files", limit: 20 },
    ],
  ])(
    "refuses when %s, before storing anything",
    async (_, file, options, refusal) => {
      const result = await store(file, options);

      expect(result.refusal).toMatchObject(refusal);
      expect(result.upload).not.toHaveBeenCalled();
    },
  );

  it("refuses without private storage, instead of a public link", async () => {
    const world = createWorld();
    world.c.set("storage", {
      supportsPrivateFiles: () => false,
      upload: world.upload,
    } as never);
    const access = await world.access();

    expect(
      (
        await refusalOf(
          async () => await storeChatFile(world.c, access, picture()),
        )
      )?.code,
    ).toBe("feature_off");
    expect(world.upload).not.toHaveBeenCalled();
  });
});

describe("assertCanAttach", () => {
  const sizeOf = async (bytes: number) => {
    const world = createWorld({
      tables: [[chats_files, [{ bytes }]]],
      uploads: { maxStorageForSubmit: 1024 },
    });
    const access = await world.access();

    return await refusalOf(
      async () => await assertCanAttach(world.c, access, [1, 2]),
    );
  };

  it("adds up the files of a message against their role's limit", async () => {
    expect(await sizeOf(1024 * 1024)).toBeNull();
    expect(await sizeOf(1024 * 1024 + 1)).toMatchObject({
      code: "files_too_large",
      limit: 1,
    });
  });
});

const FILE: ChatFileRow = {
  conversationId: 5,
  createdAt: new Date(0),
  fileId: 77,
  height: null,
  id: 9,
  kind: "image",
  messageId: null,
  mimeType: "image/png",
  name: "a.png",
  position: 0,
  scheduledId: null,
  size: 12,
  uploaderId: VIEWER.id,
  width: null,
};

describe("claimFiles", () => {
  const claim = async (
    row: Partial<ChatFileRow> | null,
    { fileIds = [9], fromScheduled = false } = {},
  ) => {
    const world = createWorld({
      tables: [[chats_files, row ? [{ ...FILE, ...row }] : []]],
    });

    return {
      refusal: await refusalOf(
        async () =>
          await claimFiles(world.db, {
            conversationId: 5,
            fileIds,
            fromScheduled,
            messageId: 60,
            uploaderId: VIEWER.id,
          }),
      ),
      writes: world.writes,
    };
  };

  it("attaches the member's own unsent file", async () => {
    const { refusal, writes } = await claim({});

    expect(refusal).toBeNull();
    expect(writes).toEqual([
      {
        kind: "update",
        table: "chats_files",
        values: { messageId: 60, position: 0, scheduledId: null },
      },
    ]);
  });

  it.each<[string, null | Partial<ChatFileRow>]>([
    ["does not exist", null],
    ["is someone else's", { uploaderId: 2 }],
    ["is from another conversation", { conversationId: 6 }],
    ["was sent already", { messageId: 59 }],
    ["waits on a scheduled message", { scheduledId: 4 }],
    ["lost its bytes", { fileId: null }],
  ])("refuses the whole message when a file %s", async (_, row) => {
    const { refusal, writes } = await claim(row);

    expect(refusal).toEqual({ code: "file_unavailable", status: 422 });
    expect(writes).toEqual([]);
  });

  it("refuses all when only some are there", async () => {
    expect((await claim({}, { fileIds: [9, 10] })).refusal?.code).toBe(
      "file_unavailable",
    );
  });

  it("lets a scheduled message hand its files on", async () => {
    expect(
      (await claim({ scheduledId: 4 }, { fromScheduled: true })).refusal,
    ).toBeNull();
  });
});

describe("toChatFile", () => {
  it("tells the browser nothing about where the bytes are", () => {
    expect(toChatFile({ ...FILE, fileId: null })).toEqual({
      available: false,
      height: null,
      id: 9,
      kind: "image",
      mimeType: "image/png",
      name: "a.png",
      size: 12,
      width: null,
    });
  });
});
