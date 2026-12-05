/**
 * Profile photos and covers for the demo members, uploaded by each member
 * through the same route as the settings page, so storage, image re-encoding
 * and the role's size rules all apply.
 */
import type { DemoImageStore } from "./lib/images";
import type { DemoMember } from "./types";

import { api, CORE_PLUGIN } from "./lib/client";
import { DEMO_PEOPLE } from "./people";

/**
 * Uploads every member's `avatar` and `cover` from `people.ts`, replacing
 * what they had. Stops at the first storage failure: unlike photos in posts,
 * a profile image cannot fall back to a link, so members keep the default.
 */
export const seedDemoProfileImages = async ({
  images,
  log,
  members,
}: {
  images: DemoImageStore;
  log: (line: string) => void;
  members: readonly DemoMember[];
}): Promise<void> => {
  const uploaded = { avatar: 0, cover: 0 };
  for (const person of DEMO_PEOPLE) {
    const member = members.find(m => m.handle === person.handle);
    if (!member) continue;

    for (const kind of ["avatar", "cover"] as const) {
      const key = person[kind];
      if (!key) continue;
      const file = await images.file(key);
      if (!file) continue;

      const form = new FormData();
      form.set("file", file);
      const result = await member.client.request(
        api(CORE_PLUGIN, `/users/images/${kind}`),
        { form, method: "POST" },
      );
      if (!result.ok) {
        log(
          `profile images: upload failed (${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}). Check the storage adapter; members keep the default avatar and no cover.`,
        );

        return;
      }
      uploaded[kind]++;
    }
  }

  log(
    `profile images: ${String(uploaded.avatar)} avatars, ${String(uploaded.cover)} covers`,
  );
};
