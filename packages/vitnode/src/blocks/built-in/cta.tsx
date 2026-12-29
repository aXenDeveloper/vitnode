import { ArrowRightIcon, MegaphoneIcon } from "@phosphor-icons/react/ssr";
import { ctaBlockSchema } from "@vitnode/api/blocks/built-in/cta";

import type { BlockComponentProps, BlockData } from "../types";

import { isValidNavigationHref } from "../../lib/navigation";
import { defineBlock } from "../define";
import { widgetFrame, widgetPanel, widgetLink } from "./styles";

type CtaData = BlockData<typeof ctaBlockSchema.fields>;

const Cta = ({ data }: BlockComponentProps<CtaData>) => (
  <div className={widgetFrame}>
    <section
      className={`${widgetPanel} flex flex-col items-start gap-3 @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-5`}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-base font-semibold text-balance @xl:text-lg">
          {data.title}
        </h2>
        {data.description ? (
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {data.description}
          </p>
        ) : null}
      </div>

      {isValidNavigationHref(data.href) ? (
        <a
          className={`${widgetLink} @xl:max-w-1/2 @xl:shrink-0`}
          href={data.href}
        >
          <ArrowRightIcon
            aria-hidden
            className="size-4 shrink-0 rtl:rotate-180"
          />
          <span>{data.label}</span>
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
