import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import {
  CalendarDotsIcon,
  ChatTextIcon,
  EnvelopeIcon,
  FolderIcon,
  LayoutIcon,
  NewspaperIcon,
  NotePencilIcon,
  SparkleIcon,
  TagIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";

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
      icon: <TreeStructureIcon aria-hidden weight="duotone" />,
    },
  ],
  contentTypes: [
    {
      definition: articleContentType,
      icon: <NewspaperIcon aria-hidden weight="duotone" />,
    },
    {
      definition: categoryContentType,
      icon: <FolderIcon aria-hidden weight="duotone" />,
    },
    {
      definition: commentContentType,
      icon: <ChatTextIcon aria-hidden weight="duotone" />,
    },
    {
      definition: storyContentType,
      icon: <NotePencilIcon aria-hidden weight="duotone" />,
    },
    {
      definition: tagContentType,
      icon: <TagIcon aria-hidden weight="duotone" />,
    },
    {
      definition: eventContentType,
      icon: <CalendarDotsIcon aria-hidden weight="duotone" />,
    },
    {
      definition: pageContentType,
      icon: <LayoutIcon aria-hidden weight="duotone" />,
    },
    {
      definition: letterContentType,
      icon: <EnvelopeIcon aria-hidden weight="duotone" />,
    },
  ],
  admin: {
    nav: [
      {
        href: "/admin/newsroom",
        icon: <SparkleIcon aria-hidden weight="duotone" />,
        id: "overview",
      },
    ],
  },
} satisfies AdminNavPluginSource;
