import { MegaphoneIcon } from "@phosphor-icons/react/ssr";
import { ctaBlockSchema } from "@vitnode/api/blocks/built-in/cta";

import type { BlockComponentProps, BlockData } from "../types";

import { isValidNavigationHref } from "../../lib/navigation";
import { defineBlock } from "../define";

type CtaData = BlockData<typeof ctaBlockSchema.fields>;

const Cta = ({ data }: BlockComponentProps<CtaData>) => (
  <div className="@container">
    <section className="border-border bg-muted/40 flex flex-col gap-4 rounded-lg border p-6 @xl:flex-row @xl:items-center @xl:justify-between @xl:p-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold text-balance @xl:text-2xl">
          {data.title}
        </h2>
        {data.description ? (
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty @xl:text-base">
            {data.description}
          </p>
        ) : null}
      </div>

      {isValidNavigationHref(data.href) ? (
        <a
          className="bg-primary text-primary-foreground hover:bg-primary/80 focus-visible:ring-ring/50 relative inline-flex w-fit shrink-0 items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1"
          href={data.href}
        >
          {data.label}
        </a>
      ) : null}
    </section>
  </div>
);

export const ctaBlock = defineBlock({
  ...ctaBlockSchema,
  component: Cta,
  icon: MegaphoneIcon,
});
