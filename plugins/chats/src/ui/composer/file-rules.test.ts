import { expect, it } from "vitest";

import { acceptFor, sortFiles } from "./file-rules";

const MB = 1024 * 1024;
const file = (name: string, type: string, size = 10): File =>
  Object.defineProperty(new File(["x"], name, { type }), "size", {
    value: size,
  });
const photo = file("photo.png", "image/png");
const report = file("report.pdf", "application/pdf");
const archive = file("all.zip", "application/zip");
const program = file("setup.exe", "application/x-msdownload");
const RULES = {
  kinds: ["image", "document"] as const,
  maxFileMb: 5,
  room: 3,
};

it("takes what the site allows and names every reason for the rest once", () => {
  const { accepted, problems } = sortFiles(
    [
      program,
      photo,
      archive,
      file("huge.png", "image/png", 5 * MB + 1),
      report,
      file("exact.png", "image/png", 5 * MB),
      photo,
      photo,
    ],
    RULES,
  );

  expect(accepted.map(item => item.name)).toEqual([
    "photo.png",
    "report.pdf",
    "exact.png",
  ]);
  expect(problems.toSorted()).toEqual(["too_large", "too_many", "type"]);
});

it("does not let a refused file take the place of a good one", () => {
  const { accepted } = sortFiles([program, photo], { ...RULES, room: 1 });

  expect(accepted).toEqual([photo]);
});

it("offers in the picker only the kinds that are allowed", () => {
  expect(acceptFor(["image"])).toContain("image/png");
  expect(acceptFor(["image"])).not.toContain("pdf");
  expect(acceptFor(["document"])).not.toContain("image/png");
  expect(acceptFor([])).toBe("");
});
