import type { ContentFrontendPluginSource } from "@vitnode/core/lib/plugin";

import {
  ChatsIcon,
  IdentificationCardIcon,
  ListChecksIcon,
  NotePencilIcon,
} from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { ForumPrefixField } from "@/pages/prefixes/forum-prefix-field";

import { forumForumsNav } from "./nav";

export const adminContent = {
  pluginId: manifest.id,
  containers: [
    {
      ...forumForumsNav,
      fields: {
        prefixes: { component: props => <ForumPrefixField {...props} /> },
      },
      settings: [
        {
          icon: IdentificationCardIcon,
          id: "general",
          sections: [
            {
              fields: ["name", "slug", "parentId", "description"],
              id: "identity",
            },
            { fields: ["icon", "color"], id: "look" },
            { fields: ["redirectUrl"], id: "redirect" },
          ],
        },
        {
          icon: ChatsIcon,
          id: "topics",
          sections: [
            { fields: ["prefixes", "prefixRequired"], id: "prefixes" },
            { fields: ["solutions"], id: "answers" },
          ],
        },
        {
          icon: NotePencilIcon,
          id: "form",
          sections: [{ fields: ["topicFields"], id: "questions" }],
        },
        {
          icon: ListChecksIcon,
          id: "polls",
          // The poll limits nest under the switch.
          sections: [{ fields: ["polls"], id: "new_topics" }],
        },
      ],
    },
  ],
} satisfies ContentFrontendPluginSource;
