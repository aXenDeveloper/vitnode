import {
  ArticleIcon,
  CalendarBlankIcon,
  CalendarPlusIcon,
  ChatsCircleIcon,
  CheckIcon,
  FileTextIcon,
  FloppyDiskIcon,
  TrashIcon,
  UserIcon,
  UserMinusIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import {
  type ToolAccess,
  ToolCatalog,
  type ToolCatalogEntry,
} from "@vitnode/core/components/ui/tool-catalog";
import React from "react";

const TOOLS: ToolCatalogEntry[] = [
  {
    description: "Published articles and their categories",
    group: "Blog",
    icon: <ArticleIcon weight="duotone" />,
    name: "read_articles",
    title: "Read articles",
  },
  {
    access: "both",
    description: "Unpublished drafts of every author",
    group: "Blog",
    icon: <FileTextIcon weight="duotone" />,
    name: "article_drafts",
    risk: "Can change drafts other people are writing",
    title: "Article drafts",
  },
  {
    access: "write",
    description: "Moves articles to the trash for 30 days",
    group: "Blog",
    icon: <TrashIcon weight="duotone" />,
    name: "delete_article",
    risk: "Can remove published articles from the site",
    title: "Delete articles",
  },
  {
    access: "both",
    description: "Topics and replies in public forums",
    group: "Forum",
    icon: <ChatsCircleIcon weight="duotone" />,
    name: "forum_topics",
    risk: "Can reply to members under the agent’s name",
    title: "Forum topics",
  },
  {
    description: "Public profiles, without email addresses",
    group: "Members",
    icon: <UserIcon weight="duotone" />,
    name: "read_members",
    title: "Member profiles",
  },
  {
    access: "write",
    description: "Stops a member from posting for a day",
    group: "Members",
    icon: <UserMinusIcon weight="duotone" />,
    name: "mute_member",
    risk: "Can stop people from posting without a review",
    title: "Mute members",
  },
  {
    description: "Community events between two dates",
    group: "Events",
    icon: <CalendarBlankIcon weight="duotone" />,
    name: "list_events",
    title: "Read events",
  },
  {
    access: "write",
    description: "Adds events to the community calendar",
    group: "Events",
    icon: <CalendarPlusIcon weight="duotone" />,
    name: "create_event",
    risk: "Can invite every member to an event",
    title: "Create events",
  },
];

const START: Record<string, ToolAccess> = {
  article_drafts: "read",
  forum_topics: "read",
  list_events: "read",
  read_articles: "read",
};

const ToolCatalogPreview = () => {
  const [access, setAccess] = React.useState(START);
  const [saved, setSaved] = React.useState(START);
  const [isSaving, setIsSaving] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const writes = Object.values(access).filter(item => item === "write").length;
  const isChanged = TOOLS.some(
    ({ name }) => (access[name] ?? "off") !== (saved[name] ?? "off"),
  );
  const state = isChanged || saved === START ? "save" : "saved";

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Tools for Community agent</CardTitle>
      </CardHeader>
      <CardContent>
        <ToolCatalog
          defaultClosed={["Members", "Events"]}
          labels={{
            access: tool => `Access for ${tool}`,
            count: (on, total) => (
              <>
                {on} of {total} on
              </>
            ),
            empty: "No tools available",
            noInputs: "This tool takes no inputs.",
            noMatches: "No tools match your search",
            read: "Read",
            readWrite: "Read and write",
            required: "Required",
            search: "Search tools",
            summary: counts => (
              <>
                {counts.on} of {counts.total} on, {counts.writes} can write
              </>
            ),
            writes: "Writes",
          }}
          onValueChange={setAccess}
          tools={TOOLS}
          value={access}
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span className="inline-flex items-center gap-1">
          <SlidingNumber value={writes} />
          {writes === 1 ? "tool" : "tools"} can change data
        </span>
        <Button
          className="ms-auto"
          disabled={!isChanged}
          isLoading={isSaving}
          onClick={() => {
            setIsSaving(true);
            timer.current = setTimeout(() => {
              setSaved(access);
              setIsSaving(false);
            }, 800);
          }}
          size="sm"
        >
          <ActionSwapIcon value={state}>
            {state === "save" ? (
              <FloppyDiskIcon aria-hidden weight="duotone" />
            ) : (
              <CheckIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={state}>
            {state === "save" ? "Save access" : "Access saved"}
          </ActionSwapText>
        </Button>
      </CardFooter>
    </Card>
  );
};

export default ToolCatalogPreview;
