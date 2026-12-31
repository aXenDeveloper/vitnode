import { HouseIcon } from "@phosphor-icons/react/ssr";
import { Breadcrumb } from "@vitnode/core/components/ui/breadcrumb";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  maxItems: number;
  page: string;
  separator: "chevron" | "slash";
}

const levels = [
  { href: "/", label: "VitNode" },
  { href: "/docs", label: "Docs" },
  { href: "/docs/ui", label: "UI" },
  { href: "/docs/ui/site", label: "Site" },
  { label: "Mobile navigation" },
];

const trail = (page: string) =>
  levels.slice(0, levels.findIndex(level => level.label === page) + 1);

export default definePlayground<Values>({
  initial: { maxItems: 4, page: "Mobile navigation", separator: "chevron" },
  controls: {
    page: { kind: "select", options: levels.map(level => level.label) },
    maxItems: { kind: "number", min: 3, max: levels.length },
    separator: { kind: "select", options: ["chevron", "slash"] },
  },
  render: ({ maxItems, page, separator }, set) => (
    <Breadcrumb
      className="w-md [&>ol]:justify-center"
      items={trail(page).map((level, index) => ({
        ...level,
        icon: index === 0 && <HouseIcon aria-hidden weight="duotone" />,
        onClick: event => {
          event.preventDefault();
          set({ page: level.label });
        },
      }))}
      maxItems={maxItems}
      separator={separator}
    />
  ),
  code: ({ maxItems, page, separator }) => ({
    name: "Breadcrumb",
    props: {
      items: {
        expression: `[\n${trail(page)
          .map(({ href, label }, index) => {
            const link = href && label !== page ? `, href: '${href}'` : "";
            const icon =
              index === 0
                ? ', icon: <HouseIcon aria-hidden weight="duotone" />'
                : "";
            return `    { label: '${label}'${link}${icon} },`;
          })
          .join("\n")}\n  ]`,
      },
      maxItems: unlessDefault(maxItems, 4),
      separator: unlessDefault(separator, "chevron"),
    },
  }),
});
