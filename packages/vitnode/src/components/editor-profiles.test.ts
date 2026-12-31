import { zodEditorProfiles } from "@vitnode/api/lib/site-settings";
import { expect, it } from "vitest";

import { toolsForEditor } from "./editor-profiles";

it("resolves per-scope exceptions before defaults", () => {
  const profiles = zodEditorProfiles.parse([
    { scope: "default", role: null, tools: ["bold", "link"] },
    { scope: "reply", role: null, tools: ["bold"] },
    { scope: "reply", role: 5, tools: ["link", "bold"] },
  ]);
  expect(toolsForEditor(profiles, "reply", 5)).toEqual(["link", "bold"]);
  expect(toolsForEditor(profiles, "reply", 6)).toEqual(["bold"]);
  expect(toolsForEditor(profiles, "topic", 5)).toEqual(["bold", "link"]);
  expect(zodEditorProfiles.safeParse([...profiles, profiles[0]]).success).toBe(
    false,
  );
});
