import {
  BookOpenIcon,
  RobotIcon,
  SparkleIcon,
  TranslateIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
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
import { Switch } from "@vitnode/core/components/ui/switch";

const ROWS = [
  {
    badge: "Smart",
    badgeVariant: "outline",
    checked: true,
    description: "Find posts by meaning.",
    icon: RobotIcon,
    title: "Semantic search",
  },
  {
    badge: "Beta",
    badgeVariant: "warning",
    checked: false,
    description: "Spot trends in discussions.",
    icon: SparkleIcon,
    title: "Insights",
  },
  {
    badge: "New",
    badgeVariant: "success",
    checked: true,
    description: "Translate posts into your site’s languages.",
    icon: TranslateIcon,
    title: "Auto-translate",
  },
] as const;

const CardSettings = () => (
  <Card className="not-prose w-full max-w-lg" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>AI features</CardTitle>
      <CardAction>
        <a
          className={buttonVariants({ size: "sm", variant: "outline" })}
          href="/docs/dev/ai"
        >
          <BookOpenIcon aria-hidden weight="duotone" />
          Read guide
        </a>
      </CardAction>
    </CardHeader>
    <CardPanel className="@container" render={<ul />}>
      {ROWS.map(row => (
        <Item key={row.title} render={<li />}>
          <ItemMedia aria-hidden className="@max-xs:hidden" variant="tile">
            <row.icon aria-hidden weight="duotone" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="flex-wrap">
              {row.title}
              <Badge variant={row.badgeVariant}>{row.badge}</Badge>
            </ItemTitle>
            <ItemDescription className="line-clamp-none">
              {row.description}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Switch aria-label={row.title} defaultChecked={row.checked} />
          </ItemActions>
        </Item>
      ))}
    </CardPanel>
    <CardFooter>Changes apply only to this preview.</CardFooter>
  </Card>
);

export default CardSettings;
