import { Badge } from "@vitnode/core/components/ui/badge";
import {
  Card,
  CardAction,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Poll } from "@vitnode/core/components/ui/poll";

const CANDIDATES = [
  { id: 1, label: "Lena Fischer" },
  { id: 2, label: "Omar Haddad" },
  { id: 3, label: "Iris Novak" },
];

const PollHiddenResultsPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Member of the month</CardTitle>
      <CardAction>
        <Badge variant="success">Voted</Badge>
      </CardAction>
    </CardHeader>
    <CardPanel className="px-4 py-2">
      <Poll
        aria-label="Member of the month"
        labels={{
          votes: count => (count === 1 ? "vote" : "votes"),
          yourChoice: "Your choice",
        }}
        options={CANDIDATES}
        value={[3]}
      />
    </CardPanel>
    <CardFooter>
      <span>
        Results open on <time dateTime="2026-03-31">March 31</time>.
      </span>
    </CardFooter>
  </Card>
);

export default PollHiddenResultsPreview;
