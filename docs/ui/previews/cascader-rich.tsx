import type { CascaderOption } from "@vitnode/core/components/ui/cascader";

import {
  CoffeeIcon,
  DropIcon,
  FlameIcon,
  GearSixIcon,
  HouseIcon,
  MegaphoneIcon,
  WavesIcon,
} from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormCascader } from "@vitnode/core/components/form/fields/cascader";
import { toast } from "sonner";
import { z } from "zod";

/** A small tile in the option's color, like a forum icon. */
const tile = (Icon: typeof CoffeeIcon, color: string) => (
  <span
    className="flex size-7 items-center justify-center rounded-md"
    style={{
      backgroundColor: `color-mix(in oklch, ${color} 14%, transparent)`,
      color,
    }}
  >
    <Icon aria-hidden className="size-4" weight="duotone" />
  </span>
);

const categories: CascaderOption[] = [
  {
    label: "Community",
    value: "community",
    color: "hsl(215, 81%, 52%)",
    description: "News from the team, and the place to say hello.",
    icon: tile(HouseIcon, "hsl(215, 81%, 52%)"),
    children: [
      {
        label: "Announcements",
        value: "announcements",
        color: "hsl(0, 67%, 55%)",
        description: "Updates, rules and events.",
        icon: tile(MegaphoneIcon, "hsl(0, 67%, 55%)"),
      },
    ],
  },
  {
    label: "Brewing",
    value: "brewing",
    color: "hsl(30, 90%, 38%)",
    description: "Recipes, technique and troubleshooting.",
    icon: tile(CoffeeIcon, "hsl(30, 90%, 38%)"),
    children: [
      {
        label: "Espresso",
        value: "espresso",
        color: "hsl(30, 99%, 31%)",
        description: "Dialing in, puck prep and milk drinks.",
        icon: tile(FlameIcon, "hsl(30, 99%, 31%)"),
        children: [
          {
            label: "Latte art",
            value: "latte-art",
            color: "hsl(340, 70%, 48%)",
            icon: tile(WavesIcon, "hsl(340, 70%, 48%)"),
          },
        ],
      },
      {
        label: "Pour-over & filter",
        value: "pour-over",
        color: "hsl(185, 97%, 29%)",
        icon: tile(DropIcon, "hsl(185, 97%, 29%)"),
      },
    ],
  },
  {
    label: "Gear",
    value: "gear",
    description: "No color: rows use the default highlight.",
    icon: tile(GearSixIcon, "var(--muted-foreground)"),
  },
];

export default function CascaderRichExample() {
  const formSchema = z.object({
    category: z.string({ error: "Choose where your topic belongs." }),
  });

  return (
    <AutoForm
      className="w-full max-w-xs"
      fields={[
        {
          id: "category",
          component: props => (
            <AutoFormCascader
              {...props}
              branchLabel={option => `Post in ${option.label}`}
              display="stacked"
              label="Category"
              options={categories}
              placeholder="Choose a category"
              searchable
              selectableBranches
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={values => {
        toast.success("Category saved", { description: values.category });
      }}
    />
  );
}
