import {
  ArticleIcon,
  ClockIcon,
  GlobeIcon,
  ListBulletsIcon,
  PencilSimpleIcon,
  TranslateIcon,
} from "@phosphor-icons/react/ssr";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";

const changes = [
  {
    icon: GlobeIcon,
    title: "Published article",
    detail: "Draft → Published",
    time: "10:30",
  },
  {
    icon: TranslateIcon,
    title: "Added translation",
    detail: "English → Polish",
    time: "10:18",
  },
  {
    icon: PencilSimpleIcon,
    title: "Edited intro",
    detail: "Version 2 → Version 3",
    time: "10:05",
  },
];

const stages = [
  {
    icon: PencilSimpleIcon,
    label: "Editing",
    task: "Introduction",
    start: 0,
    end: 8,
  },
  {
    icon: TranslateIcon,
    label: "Translation",
    task: "Polish edition",
    start: 6,
    end: 18,
  },
  {
    icon: ArticleIcon,
    label: "Review",
    task: "Final checks",
    start: 18,
    end: 30,
  },
];

export default function CardVariants() {
  return (
    <div className="not-prose flex w-full flex-col gap-6">
      <Card>
        <CardHeader>
          <CardIcon>
            <ListBulletsIcon aria-hidden />
          </CardIcon>
          <CardTitle>Article history</CardTitle>
          <CardAction className="text-muted-foreground text-xs">
            3 changes
          </CardAction>
        </CardHeader>
        <CardPanel
          className="px-3 sm:px-4 [&>li:not(:last-child)]:border-0"
          render={<ol />}
        >
          {changes.map(({ icon: Icon, title, detail, time }) => (
            <li className="group flex items-center gap-2 sm:gap-3" key={title}>
              <span className="bg-foreground/5 text-foreground grid size-8 shrink-0 place-items-center rounded-md">
                <Icon aria-hidden weight="duotone" />
              </span>
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2 py-3 group-not-last:border-b">
                <div>
                  <div className="font-medium">{title}</div>
                  <div className="text-muted-foreground text-xs leading-relaxed">
                    {detail}
                  </div>
                </div>
                <time className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {time}
                </time>
              </div>
            </li>
          ))}
        </CardPanel>
      </Card>
      <Card variant="secondary">
        <CardHeader>
          <CardIcon>
            <ClockIcon aria-hidden weight="duotone" />
          </CardIcon>
          <CardTitle>Publish timeline</CardTitle>
          <CardAction className="text-muted-foreground bg-foreground/5 rounded-full px-2 py-0.5 text-xs">
            30 min
          </CardAction>
        </CardHeader>
        <CardContent className="@container/timeline grid grid-cols-[auto_1fr] items-center gap-x-4 py-2">
          <div className="text-muted-foreground col-start-2 flex justify-between text-xs tabular-nums">
            <time>10:00</time>
            <time className="hidden @xs/timeline:block">10:15</time>
            <time>10:30</time>
          </div>
          {stages.map(({ icon: Icon, label, task, start, end }) => (
            <div className="group contents" key={label}>
              <div className="py-2">
                <div className="font-medium">{label}</div>
                <div className="text-muted-foreground text-xs">
                  {end - start} min
                </div>
              </div>
              <div className="grid h-full grid-cols-30 items-center group-not-last:border-b">
                <span
                  aria-hidden
                  className="col-start-16 row-start-1 h-full border-s border-dashed"
                />
                <div
                  className={
                    end === 30
                      ? "bg-primary/25 text-foreground border-primary row-start-1 rounded-md border-e-2"
                      : "bg-foreground/5 text-foreground row-start-1 rounded-md"
                  }
                  style={{ gridColumn: `${start + 1} / ${end + 1}` }}
                >
                  <span className="flex h-7 items-center justify-center gap-1.5 px-1.5 text-xs @lg/timeline:justify-start">
                    <Icon aria-hidden className="shrink-0" weight="duotone" />
                    <span className="sr-only @lg/timeline:not-sr-only">
                      {task}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
