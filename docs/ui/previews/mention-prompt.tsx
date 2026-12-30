import {
  ListChecksIcon,
  SparkleIcon,
  TextAlignLeftIcon,
  TranslateIcon,
} from "@phosphor-icons/react/ssr";
import { Avatar, AvatarFallback } from "@vitnode/core/components/ui/avatar";
import {
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  MentionPromptComposer,
  type PromptSuggestion,
} from "@vitnode/core/components/ui/mention-prompt";
import React from "react";

const person = (label: string, description: string): PromptSuggestion => ({
  description,
  group: "People",
  icon: (
    <Avatar size="sm">
      <AvatarFallback>{label[0]}</AvatarFallback>
    </Avatar>
  ),
  label,
  trigger: "@",
});

const command = (
  label: string,
  description: string,
  icon: React.ReactNode,
  keywords: string,
): PromptSuggestion => ({
  description,
  group: "Commands",
  icon,
  keywords,
  label,
  trigger: "/",
});

const SUGGESTIONS: readonly PromptSuggestion[] = [
  {
    description: "Answers from this topic",
    group: "Assistants",
    icon: <SparkleIcon aria-hidden className="text-primary" weight="duotone" />,
    keywords: "ai",
    label: "Assistant",
    trigger: "@",
  },
  person("Ada", "Release manager"),
  person("Maya Chen", "Design"),
  person("Noah Patel", "Community"),
  command(
    "Summarize",
    "Sum up a topic in one line",
    <TextAlignLeftIcon aria-hidden />,
    "brief shorten",
  ),
  command(
    "Translate",
    "Put the text in another language",
    <TranslateIcon aria-hidden weight="duotone" />,
    "language",
  ),
  command(
    "Decisions",
    "List what was agreed and by whom",
    <ListChecksIcon aria-hidden weight="duotone" />,
    "tasks todo",
  ),
];

const MentionPromptPreview = () => {
  const [prompt, setPrompt] = React.useState("");
  const [sent, setSent] = React.useState("");

  return (
    <div className="not-prose flex min-h-88 w-full max-w-lg flex-col">
      <Card variant="secondary">
        <CardHeader>
          <CardTitle render={<h3 />}>Ask about this topic</CardTitle>
          <CardDescription aria-live="polite" className="text-xs">
            {sent ? `Sent: ${sent}` : "People you mention get a notification"}
          </CardDescription>
        </CardHeader>
        <CardPanel className="focus-within:ring-ring">
          <MentionPromptComposer
            emptyLabel="No matching people or commands"
            hint="@ to mention · / for commands"
            keyLabels={{ close: "close", move: "move", pick: "pick" }}
            label="Ask about this topic"
            onSubmit={() => {
              setSent(prompt.trim());
              setPrompt("");
            }}
            onValueChange={setPrompt}
            placeholder="Ask a question, @ to mention, / for commands"
            submitLabel="Send question"
            suggestions={SUGGESTIONS}
            triggerLabels={{ "/": "Add a command", "@": "Mention someone" }}
            value={prompt}
          />
        </CardPanel>
      </Card>
    </div>
  );
};

export default MentionPromptPreview;
