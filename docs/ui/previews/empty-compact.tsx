import { PuzzlePieceIcon } from "@phosphor-icons/react/ssr";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";

export default function EmptyCompactExample() {
  return (
    <Card className="not-prose w-full max-w-110" size="sm">
      <CardHeader className="border-b">
        <CardTitle>Plugin details</CardTitle>
      </CardHeader>
      <CardContent>
        <Empty className="min-h-36 p-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PuzzlePieceIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<p />}>No plugin selected</EmptyTitle>
            <EmptyDescription>
              Choose a plugin to see its version and settings.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </CardContent>
    </Card>
  );
}
