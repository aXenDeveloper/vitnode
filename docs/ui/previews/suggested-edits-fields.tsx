import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  diffSuggestedEdits,
  SuggestedEdits,
  SuggestedEditsText,
} from "@vitnode/core/components/ui/suggested-edits";

const FIELDS = [
  {
    label: "Search description",
    original: "",
    result: "Write, review and publish articles together in one editor.",
  },
  {
    label: "Introduction",
    original:
      "The new editor is here.\n\nIt was made so that people who write together can leave comments, compare versions and publish without leaving the page.",
    result:
      "The new editor is here.\n\nTeams can now leave comments, compare versions and publish without leaving the page.",
  },
];

const SuggestedEditsFieldsPreview = () => (
  <Card className="not-prose w-full max-w-lg" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Changes in this article</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-5">
      {FIELDS.map(field => (
        <section className="flex flex-col gap-1" key={field.label}>
          <h4 className="text-muted-foreground text-xs font-medium">
            {field.label}
          </h4>
          <SuggestedEdits
            content={diffSuggestedEdits(field.original, field.result)}
          >
            <SuggestedEditsText />
          </SuggestedEdits>
        </section>
      ))}
    </CardContent>
  </Card>
);

export default SuggestedEditsFieldsPreview;
