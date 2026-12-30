import { FileIcon, PackageIcon } from "@phosphor-icons/react/ssr";
import { Input } from "@vitnode/core/components/ui/input";
import { ScrollArea } from "@vitnode/core/components/ui/scroll-area";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";

import { definePlayground, PlaygroundSelect } from "../shell";

const HEIGHTS = ["h-48", "h-72", "h-96"] as const;

interface Values extends Record<string, unknown> {
  height: (typeof HEIGHTS)[number];
  rows: number;
}

const packages = [
  ["@vitnode/core", "React components and AdminCP"],
  ["@vitnode/api", "Hono server and Content Engine"],
  ["@vitnode/blog", "Blog posts and categories"],
  ["@vitnode/forum", "Forums and discussions"],
  ["@vitnode/elasticsearch", "Content search"],
  ["@vitnode/node-cron", "Scheduled tasks"],
  ["@vitnode/nodemailer", "Email delivery over SMTP"],
  ["@vitnode/resend", "Email delivery through Resend"],
  ["@vitnode/s3", "Amazon S3 and Cloudflare R2 storage"],
  ["@vitnode/stripe", "Stripe Checkout payments"],
  ["@vitnode/supabase-storage", "File uploads with Supabase"],
  ["create-vitnode-app", "App and plugin setup"],
] as const;

const files = [
  "package.json",
  "README.md",
  "tsconfig.json",
  "vitest.config.ts",
  "oxlint.config.ts",
];

export default definePlayground<Values>({
  initial: { height: "h-72", rows: packages.length },
  controls: {
    className: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={height => set({ height: height as Values["height"] })}
          options={HEIGHTS}
          value={values.height}
        />
      ),
    },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <Input
            aria-label="Number of packages"
            className="max-w-24 tabular-nums"
            id={id}
            inputMode="numeric"
            max={packages.length}
            min={1}
            onChange={event => {
              const next = event.target.valueAsNumber;
              if (!Number.isNaN(next))
                set({
                  rows: Math.min(
                    packages.length,
                    Math.max(1, Math.round(next)),
                  ),
                });
            }}
            type="number"
            value={values.rows}
          />
          <span className="text-muted-foreground text-sm">packages</span>
        </div>
      ),
    },
  },
  render: ({ height, rows }) => (
    <section className="bg-card text-card-foreground grid w-full max-w-sm min-w-0 grid-cols-1 overflow-hidden rounded-xl border shadow-xs">
      <header className="flex items-center justify-between border-b px-4 py-3 text-sm font-medium">
        <h3 className="text-balance">Packages</h3>
        <SlidingNumber
          className="text-muted-foreground text-xs tabular-nums"
          value={rows}
        />
      </header>
      <ScrollArea aria-label="Packages" className={height}>
        <ul className="py-1">
          {packages.slice(0, rows).map(([name, description]) => (
            <li className="flex items-center gap-2.5 px-4 py-2" key={name}>
              <PackageIcon
                aria-hidden
                className="text-muted-foreground size-4 shrink-0"
                weight="duotone"
              />
              <div className="grid min-w-0">
                <span className="truncate text-sm" title={name}>
                  {name}
                </span>
                <span
                  className="text-muted-foreground truncate text-xs"
                  title={description}
                >
                  {description}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </ScrollArea>
      <ScrollArea aria-label="Project files" className="border-t">
        <ul className="flex w-max gap-1.5 px-4 py-3">
          {files.map(file => (
            <li
              className="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs shadow-xs"
              key={file}
            >
              <FileIcon
                aria-hidden
                className="text-muted-foreground size-4"
                weight="duotone"
              />
              {file}
            </li>
          ))}
        </ul>
      </ScrollArea>
    </section>
  ),
  code: ({ height }) => ({
    name: "section",
    props: {
      className:
        "bg-card text-card-foreground grid w-full max-w-sm grid-cols-1 overflow-hidden rounded-xl border shadow-xs",
    },
    children: [
      {
        name: "ScrollArea",
        props: { "aria-label": "Packages", className: height },
        children: [{ name: "ul", children: ["..."] }],
      },
      {
        name: "ScrollArea",
        props: { "aria-label": "Project files", className: "border-t" },
        children: [
          {
            name: "ul",
            props: { className: "flex w-max gap-1.5 px-4 py-3" },
            children: ["..."],
          },
        ],
      },
    ],
  }),
  stageClassName: "min-h-128",
});
