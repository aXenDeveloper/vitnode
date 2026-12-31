import { expect, it } from "vitest";

import { resolveEditorPreview } from "./editor-previews";

it("rebuilds the frame URL and drops untrusted query parameters", () => {
  expect(resolveEditorPreview("https://vimeo.com/125?autoplay=1")?.frame).toBe(
    "https://player.vimeo.com/video/125?dnt=1",
  );
  expect(
    resolveEditorPreview("https://vimeo.com.example.org/125")?.frame,
  ).toBeUndefined();
  expect(resolveEditorPreview("https://user@example.com/")).toBeNull();
  expect(resolveEditorPreview("javascript:alert(1)")).toBeNull();
});

it("allows hosts to provide their own metadata without requesting the target", () => {
  expect(
    resolveEditorPreview("https://example.org/a", [
      url => ({ title: url.pathname, frame: "data:text/html,test" }),
    ]),
  ).toMatchObject({ title: "/a", frame: undefined });
});
