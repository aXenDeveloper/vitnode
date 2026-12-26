import {
  ArrowRightIcon,
  CalendarDotsIcon,
  DatabaseIcon,
  HardDrivesIcon,
  PulseIcon,
  TimerIcon,
} from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import {
  Card,
  CardAction,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@vitnode/core/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@vitnode/core/components/ui/dialog'
import { Progress } from '@vitnode/core/components/ui/progress'
import { Slider } from '@vitnode/core/components/ui/slider'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import { ToolActivity } from '@vitnode/core/components/ui/tool-activity'
import React from 'react'

const tools = [
  {
    name: 'Search',
    calls: [54, 80, 52, 48, 69, 46, 61, 58, 76, 80, 50, 62, 70, 32],
  },
  {
    name: 'Read',
    calls: [14, 43, 28, 41, 30, 42, 33, 38, 29, 34, 49, 40, 35, 18],
  },
  { name: 'Edit', calls: [0, 15, 0, 0, 0, 19, 0, 0, 8, 24, 0, 0, 0, 9] },
  { name: 'Test', calls: [10, 0, 0, 0, 12, 14, 0, 0, 0, 0, 0, 12, 18, 8] },
  { name: 'Deploy', calls: [0, 0, 4, 8, 5, 6, 12, 4, 0, 0, 0, 8, 0, 4] },
]
const time = [
  { name: 'Working', duration: '25h 12m', share: 56, color: 'bg-chart-1' },
  { name: 'Tools', duration: '6h 18m', share: 14, color: 'bg-chart-4' },
  { name: 'Waiting', duration: '9h 54m', share: 22, color: 'bg-chart-5' },
  { name: 'Idle', duration: '3h 36m', share: 8, color: 'bg-chart-2' },
]
const tokens = [
  148, 181, 93, 121, 186, 152, 74, 109, 207, 220, 279, 177, 201, 140, 171, 149,
  138, 197, 149, 147, 90, 165, 143, 191,
]
const runs = tokens.map((value, run) => ({ id: run + 1, value }))
const latency = [
  9, 10, 11, 12, 14, 16, 20, 19, 21, 24, 18, 12, 11, 10, 12, 13,
].map((value, sample) => ({ hour: 6 + sample, value }))
const total = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0)

const Details = ({
  title,
  description,
  rows,
  control,
}: {
  control?: React.ReactNode
  description: string
  rows: [string, React.ReactNode][]
  title: string
}) => (
  <Dialog>
    <DialogTrigger
      render={
        <Button
          aria-label={`Open ${title.toLowerCase()}`}
          size="xs"
          variant="outline"
        >
          <ArrowRightIcon aria-hidden />
          Open
        </Button>
      }
    />
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <dl className="divide-y text-sm">
        {rows.map(([name, value]) => (
          <div className="flex flex-wrap justify-between gap-2 py-2" key={name}>
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {control}
    </DialogContent>
  </Dialog>
)

const Metric = ({
  title,
  icon,
  children,
  ...details
}: React.ComponentProps<typeof Details> & {
  children: React.ReactNode
  icon: React.ReactNode
}) => (
  <Card variant="secondary">
    <CardHeader className="px-2 pt-1.5 pb-2.5">
      <CardTitle className="flex items-center gap-2">
        <span className="bg-card text-foreground ring-border grid size-7 shrink-0 place-items-center rounded-md shadow-xs ring-1 [&>svg]:size-4">
          {icon}
        </span>
        {title}
      </CardTitle>
      <CardAction>
        <Details {...details} title={title} />
      </CardAction>
    </CardHeader>
    <CardPanel className="min-h-37.5 justify-center">
      <div className="p-3">{children}</div>
    </CardPanel>
  </Card>
)

const Budget = () => {
  const [limit, setLimit] = React.useState(250)
  const over = tokens.filter((value) => value > limit).length
  const average = Math.round(total(tokens) / tokens.length)
  return (
    <Metric
      control={
        <Slider
          aria-label="Token limit in thousands"
          max={300}
          min={100}
          onValueChange={setLimit}
          step={10}
          value={limit}
        />
      }
      description="Adjust the limit to see how many of the last 24 runs would exceed it."
      icon={
        <DatabaseIcon aria-hidden className="text-success" weight="duotone" />
      }
      rows={[
        ['Average', `${average}k`],
        ['Over budget', <SlidingNumber key="over" value={over} />],
        [
          'Token limit',
          <span key="limit">
            <SlidingNumber value={limit} />k
          </span>,
        ],
      ]}
      title="Tokens per run"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="font-semibold">{average}k avg</span>
          <span className="text-muted-foreground text-xs">
            Limit <SlidingNumber value={limit} />k
          </span>
          <span className="text-xs">
            <SlidingNumber value={over} /> over budget
          </span>
        </div>
        <div
          aria-hidden
          className="relative flex h-16 items-end justify-between"
        >
          {runs.map(({ id, value }) => (
            <span
              className={`w-1 rounded-full transition-colors duration-150 ${value > limit ? 'bg-destructive' : 'bg-chart-4/60'}`}
              key={id}
              style={{ height: `${value / 3}%` }}
            />
          ))}
          <span
            className="bg-destructive/50 absolute inset-x-0 h-px"
            style={{ bottom: `${limit / 3}%` }}
          />
        </div>
        <div className="text-muted-foreground flex justify-between text-xs">
          <span>24 runs ago</span>
          <span>Latest</span>
        </div>
      </div>
    </Metric>
  )
}

const AgentOverview = () => (
  <div className="not-prose @container/overview w-full">
    <div className="grid gap-3 @min-[34rem]/overview:grid-cols-2">
      <ToolActivity
        action={
          <Details
            description="Calls by tool from June&nbsp;14 to 27."
            rows={tools.map((tool) => [tool.name, total(tool.calls)])}
            title="Tool calls"
          />
        }
        days={Array.from({ length: 14 }, (_, day) => String(day + 14))}
        summary="14&nbsp;days · 5 tools"
        title="Tool calls"
        today="Today"
        tools={tools}
        unit="calls"
      />
      <Metric
        description="The agent logged 45&nbsp;hours this week, including time spent waiting for approval."
        icon={
          <TimerIcon aria-hidden className="text-chart-1" weight="duotone" />
        }
        rows={time.map((item) => [item.name, item.duration])}
        title="Time this week"
      >
        <div className="flex flex-col gap-3">
          <strong className="text-base font-semibold">45h 00m</strong>
          <div
            aria-hidden
            className="flex h-5 overflow-hidden rounded-xs [mask-image:repeating-linear-gradient(to_right,black_0_4px,transparent_4px_6px)]"
          >
            {time.map((item) => (
              <span
                className={item.color}
                key={item.name}
                style={{ flex: item.share }}
              />
            ))}
          </div>
          <dl className="grid grid-cols-4 gap-1 text-xs">
            {time.map((item) => (
              <div key={item.name}>
                <dt className="text-muted-foreground">{item.name}</dt>
                <dd className="font-medium">{item.share}%</dd>
              </div>
            ))}
          </dl>
        </div>
      </Metric>
      <Budget />
      <Metric
        description="Time to the first response in each hourly sample. The target is 1.5&nbsp;seconds."
        icon={<PulseIcon aria-hidden className="text-chart-5" />}
        rows={[
          ['Fastest', '0.9\u00a0s'],
          ['Slowest', '2.4\u00a0s'],
          ['Above target', '6 of 16 samples'],
        ]}
        title="Response time"
      >
        <div className="grid grid-cols-[auto_1fr] items-center gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">Now · 1.3&nbsp;s</span>
            <strong className="font-semibold">0.9–2.4&nbsp;s</strong>
          </div>
          <div aria-hidden className="border-s ps-3">
            <div className="relative flex h-20 items-end justify-between">
              {latency.map(({ hour, value }) => (
                <span
                  className="bg-chart-1/35 flex w-1 overflow-hidden rounded-full"
                  key={hour}
                  style={{ height: `${value * 4}%` }}
                >
                  <span
                    className="bg-chart-5 w-full"
                    style={{ height: `${Math.max(0, 1 - 15 / value) * 100}%` }}
                  />
                </span>
              ))}
              <span className="bg-chart-5/40 absolute inset-x-0 bottom-3/5 h-px" />
            </div>
            <div className="text-muted-foreground flex justify-between text-xs">
              <span>06</span>
              <span>11</span>
              <span>16</span>
              <span>21</span>
            </div>
          </div>
        </div>
      </Metric>
      <Metric
        description="The agent is copying published articles to the new search index."
        icon={
          <HardDrivesIcon
            aria-hidden
            className="text-chart-1"
            weight="duotone"
          />
        }
        rows={[
          ['Copied', '3,600 articles'],
          ['Remaining', '6,400 articles'],
          ['Throughput', '800 per minute'],
        ]}
        title="Index migration"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="font-medium">
              Postgres
              <div className="text-muted-foreground text-xs">articles</div>
            </div>
            <span className="text-muted-foreground text-xs">8&nbsp;min left</span>
            <div className="text-end font-medium">
              Elastic<div className="text-muted-foreground text-xs">search</div>
            </div>
          </div>
          <Progress
            aria-label="Articles copied"
            className="[&_[data-slot=progress-track]]:h-4"
            indicatorClassName="bg-linear-to-r from-chart-1 to-primary"
            value={36}
          />
        </div>
      </Metric>
      <Metric
        description="The agent checks new articles for broken links every morning."
        icon={
          <CalendarDotsIcon
            aria-hidden
            className="text-chart-5"
            weight="duotone"
          />
        }
        rows={[
          ['Start', '09:00 UTC'],
          ['Duration', '1 hour'],
          ['Frequency', 'Daily'],
        ]}
        title="Next run"
      >
        <div className="flex flex-col gap-2 text-xs">
          <div className="text-muted-foreground flex justify-between tabular-nums">
            <span>08:00</span>
            <span>09:00</span>
            <span>10:00</span>
            <span>11:00</span>
          </div>
          <div className="bg-muted text-foreground grid grid-cols-3 rounded-sm">
            <span className="bg-destructive-soft text-destructive col-start-2 rounded-sm py-1.5 text-center font-medium">
              Link check
            </span>
          </div>
          <div className="flex flex-wrap justify-between gap-1">
            <span>09:00 UTC · 1h</span>
            <span className="text-muted-foreground">Starts in 2&nbsp;min</span>
          </div>
        </div>
      </Metric>
    </div>
  </div>
)

export default AgentOverview
