import { ArrowRightIcon, BrowserIcon } from "@phosphor-icons/react/ssr";
import { heroBlockSchema } from "@vitnode/api/blocks/built-in/hero";

import type { BlockComponentProps, BlockData } from "../types";

import { isValidNavigationHref } from "../../lib/navigation";
import { defineBlock } from "../define";
import { widgetFrame, widgetPanel, widgetLink } from "./styles";

type HeroData = BlockData<typeof heroBlockSchema.fields>;

const Hero = ({ data }: BlockComponentProps<HeroData>) => {
  const centered = data.align === "center";

  return (
    <div className={widgetFrame}>
      <section
        className={`${widgetPanel} flex flex-col gap-3 @xl:gap-4 @xl:p-8 @3xl:p-10 ${centered ? "items-center text-center" : ""}`}
      >
        {data.eyebrow ? (
          <p className="text-muted-foreground text-sm font-medium">
            {data.eyebrow}
          </p>
        ) : null}

        <h1 className="text-2xl font-semibold tracking-tight text-balance @xl:text-3xl @3xl:text-4xl">
          {data.title}
        </h1>

        {data.description ? (
          <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed text-pretty @xl:text-base">
            {data.description}
          </p>
        ) : null}

        {data.linkHref &&
        data.linkLabel &&
        isValidNavigationHref(data.linkHref) ? (
          <a className={widgetLink} href={data.linkHref}>
            <ArrowRightIcon
              aria-hidden
              className="size-4 shrink-0 rtl:rotate-180"
            />
            <span>{data.linkLabel}</span>
          </a>
        ) : null}
      </section>
    </div>
  );
};

export const heroBlock = defineBlock({
  ...heroBlockSchema,
  component: Hero,
  icon: BrowserIcon,
});
