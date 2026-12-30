import { SparkleIcon } from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  SuggestedEdits,
  SuggestedEditsBar,
  type SuggestedEditsContent,
  type SuggestedEditsLabels,
  SuggestedEditsText,
} from "@vitnode/core/components/ui/suggested-edits";

const CONTENT: SuggestedEditsContent = [
  "Hi Noah,\n\n",
  {
    id: "opening",
    insert: "Your tickets are ready.",
    reason: "Starts with the news",
    remove:
      "We are writing to let you know that your tickets have now been issued.",
  },
  " Show the code at the ",
  {
    id: "door",
    insert: "main door",
    reason: "Names the place",
    remove: "designated entry point of the venue",
  },
  " from 17:30. ",
  {
    id: "arrive",
    insert: "Come early",
    reason: "“Prior to” becomes “early”",
    remove: "Kindly ensure that you arrive in good time",
  },
  " if you want a seat near the stage. ",
  {
    id: "refund",
    insert: "Can’t make it? Reply by Friday for a refund.",
    reason: "Says what to do, and by when",
    remove: "Refund requests can be submitted until the end of the week.",
  },
  "\n\nIris, Hilltop meetup",
];

const LABELS: SuggestedEditsLabels = {
  accept: "Accept edit",
  acceptAll: "Accept all",
  edit: ({ insert, remove }, { decision, position, total }) =>
    `Edit ${position} of ${total}${decision ? `, ${decision}` : ""}: replace “${remove}” with “${insert}”`,
  keys: "Press Enter to accept, Backspace to reject.",
  pending: count => (count === 1 ? "1 edit" : `${count} edits`),
  position: (position, total) => `Edit ${position} of ${total}`,
  reject: "Reject edit",
  rejectAll: "Reject all",
  reviewed: "All reviewed",
  totals: (accepted, rejected) => `${accepted} accepted, ${rejected} rejected`,
  undo: "Undo",
};

const SuggestedEditsPreview = () => (
  <SuggestedEdits
    className="not-prose w-full max-w-lg"
    content={CONTENT}
    labels={LABELS}
  >
    <Card variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Reply to Noah Patel</CardTitle>
        <CardDescription className="text-xs">
          Tickets for the April meetup
        </CardDescription>
        <CardAction>
          <Badge size="md" variant="info">
            <SparkleIcon aria-hidden weight="duotone" />
            Plain language
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <SuggestedEditsText />
      </CardContent>
      <CardFooter>
        <SuggestedEditsBar summary="Shorter, wording only" />
      </CardFooter>
    </Card>
  </SuggestedEdits>
);

export default SuggestedEditsPreview;
