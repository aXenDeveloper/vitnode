import { ChatsCircleIcon } from "@phosphor-icons/react/ssr";
import { AiSummary } from "@vitnode/core/components/ui/ai-summary";

const AiSummaryEmptyPreview = () => (
  <AiSummary
    className="not-prose w-full max-w-md"
    emptyState="A summary appears here after 5 messages."
    lessLabel="Show less"
    messages={[
      { author: "Ada", id: "ada", text: "Shall we plan the next release?" },
      { author: "Noah", id: "noah", text: "Yes, I’ll start a list." },
    ]}
    messagesLabel="Messages in Release 2.1"
    moreLabel={count => `+ ${count} more`}
    source="Release 2.1"
    sourceIcon={<ChatsCircleIcon aria-hidden weight="duotone" />}
    sourceMeta="2 messages"
  />
);

export default AiSummaryEmptyPreview;
