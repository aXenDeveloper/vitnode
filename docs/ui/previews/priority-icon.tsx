import {
  Card,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@vitnode/core/components/ui/item";
import { PriorityIcon } from "@vitnode/core/components/ui/priority-icon";

const JOBS = [
  {
    detail: "To maya@example.com",
    label: "High priority",
    priority: 1,
    status: "Running",
    title: "Send a sign-in link",
  },
  {
    detail: "1,240 of 3,800 posts",
    label: "Normal priority",
    priority: 0,
    status: "Queued",
    title: "Rebuild the search index",
  },
  {
    detail: "Older than 90 days",
    label: "Low priority",
    priority: -1,
    status: "Queued",
    title: "Archive logs",
  },
];

const PriorityIconPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Job queue</CardTitle>
    </CardHeader>
    <CardPanel render={<ul />}>
      {JOBS.map(job => (
        <Item key={job.title} render={<li />}>
          <ItemMedia>
            <PriorityIcon label={job.label} priority={job.priority} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{job.title}</ItemTitle>
            <ItemDescription>{job.detail}</ItemDescription>
          </ItemContent>
          <ItemActions className="text-muted-foreground">
            {job.status}
          </ItemActions>
        </Item>
      ))}
    </CardPanel>
    <CardFooter>Higher priorities run first.</CardFooter>
  </Card>
);

export default PriorityIconPreview;
