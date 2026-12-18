import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { CalendarDotsIcon } from "@vitnode/core/icons/calendar-dots";
import { ChatTextIcon } from "@vitnode/core/icons/chat-text";
import { EnvelopeIcon } from "@vitnode/core/icons/envelope";
import { FolderIcon } from "@vitnode/core/icons/folder";
import { LayoutIcon } from "@vitnode/core/icons/layout";
import { NewspaperIcon } from "@vitnode/core/icons/newspaper";
import { NotePencilIcon } from "@vitnode/core/icons/note-pencil";
import { SparkleIcon } from "@vitnode/core/icons/sparkle";
import { TagIcon } from "@vitnode/core/icons/tag";
import { TreeStructureIcon } from "@vitnode/core/icons/tree-structure";

import { articleContentType } from "@/content/article";
import { categoryContentType } from "@/content/category";
import { commentContentType } from "@/content/comment";
import { deskContainers } from "@/content/desks";
import { eventContentType } from "@/content/event";
import { letterContentType } from "@/content/letter";
import { pageContentType } from "@/content/page";
import { storyContentType } from "@/content/story";
import { tagContentType } from "@/content/tag";
import { manifest } from "@/manifest.gen";

export const adminNav = {
  pluginId: manifest.id,
  containers: [
    {
      definition: deskContainers,
      icon: <TreeStructureIcon aria-hidden />,
    },
  ],
  contentTypes: [
    {
      definition: articleContentType,
      icon: <NewspaperIcon aria-hidden />,
    },
    {
      definition: categoryContentType,
      icon: <FolderIcon aria-hidden />,
    },
    {
      definition: commentContentType,
      icon: <ChatTextIcon aria-hidden />,
    },
    {
      definition: storyContentType,
      icon: <NotePencilIcon aria-hidden />,
    },
    {
      definition: tagContentType,
      icon: <TagIcon aria-hidden />,
    },
    {
      definition: eventContentType,
      icon: <CalendarDotsIcon aria-hidden />,
    },
    {
      definition: pageContentType,
      icon: <LayoutIcon aria-hidden />,
    },
    {
      definition: letterContentType,
      icon: <EnvelopeIcon aria-hidden />,
    },
  ],
  admin: {
    nav: [
      {
        href: "/admin/newsroom",
        icon: <SparkleIcon aria-hidden />,
        id: "overview",
      },
    ],
  },
} satisfies AdminNavPluginSource;
