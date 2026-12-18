import { join } from "node:path";
import { expect, it } from "vitest";

import { reachedFiles, SRC_ROOT } from "@/tests/import-graph";

it.each([
  "components/user-preview-provider.tsx",
  "views/notifications/notification-toast-banner.tsx",
])("%s leaves profile previews to pages with member links", entry => {
  const eager = reachedFiles(join(SRC_ROOT, entry), { dynamic: false });

  expect(eager).not.toContain(join("components", "user-preview.tsx"));
  expect(eager).not.toContain(join("components", "user-preview-popup.tsx"));
  expect(eager).not.toContain(join("views", "profile", "profile-query.ts"));
});

it.each(["user-preview.tsx", "user-preview-card.tsx"])(
  "%s keeps the touch drawer out of desktop previews",
  file => {
    const eager = reachedFiles(join(SRC_ROOT, "components", file), {
      dynamic: false,
    });

    expect(eager).not.toContain(join("components", "ui", "drawer.tsx"));
    expect(eager).not.toContain(join("components", "user-preview-drawer.tsx"));
  },
);
