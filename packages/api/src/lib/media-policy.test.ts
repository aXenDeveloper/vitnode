import { describe, expect, it } from "vitest";

import { memberMediaPolicy } from "./media-policy";
import { mediaDefaults } from "./media-settings";

const role = {
  mediaSettings: mediaDefaults,
  allowUploadFiles: true,
  editorUploadKinds: ["image" as const],
  totalMaxStorage: 100,
  maxStorageForSubmit: 20,
};

describe("member media policy", () => {
  it("shows editor storage without granting standalone uploads", () => {
    expect(memberMediaPolicy([role])).toMatchObject({
      upload: false,
      folders: false,
      reuse: true,
      maxTotalBytes: 102400,
      kinds: [],
    });
  });
  it("uses only roles granting library uploads to set their limits", () => {
    const uploader = {
      ...role,
      allowUploadFiles: false,
      mediaSettings: { ...mediaDefaults, upload: true, extensions: [".png"] },
    };
    expect(
      memberMediaPolicy([{ ...role, totalMaxStorage: null }, uploader]),
    ).toMatchObject({
      upload: true,
      folders: false,
      extensions: [".png"],
      maxTotalBytes: 102400,
      kinds: ["image"],
    });
  });
  it("requires one role granting all directory upload permissions", () => {
    const policy = memberMediaPolicy([
      {
        ...role,
        mediaSettings: { ...mediaDefaults, upload: true, uploadFolders: true },
      },
      { ...role, mediaSettings: { ...mediaDefaults, folders: true } },
    ]);
    expect(policy.uploadFolders).toBe(false);
  });
});
