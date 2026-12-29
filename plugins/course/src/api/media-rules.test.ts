import { describe, expect, it } from "vitest";

import { matchesFileType, materialRange } from "./media-rules";

describe("uploaded lesson materials", () => {
  const pdf = new TextEncoder().encode("%PDF-1.6\n%%EOF");
  it("requires a supported combination of file signature, type and extension", () => {
    expect(matchesFileType(pdf, "application/pdf", "Załącznik.PDF")).toBe(true);
    expect(matchesFileType(pdf, "image/jpeg", "page.jpg")).toBe(false);
    expect(matchesFileType(pdf, "application/pdf", "page.jpg")).toBe(false);
    expect(matchesFileType(pdf, "text/html", "page.pdf")).toBe(false);
    expect(
      matchesFileType(
        new TextEncoder().encode("<html>hello</html>"),
        "application/pdf",
        "page.pdf",
      ),
    ).toBe(false);
    expect(
      matchesFileType(pdf.slice(0, 5), "application/pdf", "page.pdf"),
    ).toBe(false);
  });
  it.each([
    "../test.pdf",
    "..\\test.pdf",
    "doc\n.pdf",
    "doc\u0000.pdf",
    "a".repeat(200) + ".pdf",
  ])("rejects unsafe filename %j", name => {
    expect(matchesFileType(pdf, "application/pdf", name)).toBe(false);
  });
  it.each([
    { name: "photo.jpeg", type: "image/jpeg", header: [255, 216, 255] },
    {
      name: "chart.png",
      type: "image/png",
      header: [137, 80, 78, 71, 13, 10, 26, 10],
    },
    {
      name: "demo.mp4",
      type: "video/mp4",
      header: [0, 0, 0, 24, 102, 116, 121, 112],
    },
    { name: "intro.mp3", type: "audio/mpeg", header: [73, 68, 51] },
  ])("recognises $type with a matching header", ({ name, type, header }) => {
    const bytes = new Uint8Array(32);
    bytes.set(header);
    expect(matchesFileType(bytes, type, name)).toBe(true);
  });
});

describe("private media byte ranges", () => {
  it.each([
    { range: undefined, start: 0, end: 99 },
    { range: "bytes=0-0", start: 0, end: 0 },
    { range: "bytes=20-36", start: 20, end: 36 },
    { range: "bytes=80-100", start: 80, end: 99 },
    { range: "bytes=99-", start: 99, end: 99 },
    { range: "bytes=-5", start: 95, end: 99 },
    { range: "bytes=-200", start: 0, end: 99 },
  ])("selects an inclusive byte slice for $range", ({ range, start, end }) => {
    expect(materialRange(range, 100)).toEqual({ start, end });
  });
  it.each([
    "bytes=0-2,4-6",
    "bytes=100-",
    "bytes=1-0",
    "bytes=-0",
    "bytes=-",
    "items=3-5",
    "bytes=999999999999999999-",
  ])("rejects invalid or unsatisfiable request %s", range => {
    expect(materialRange(range, 100)).toBeNull();
  });
});
