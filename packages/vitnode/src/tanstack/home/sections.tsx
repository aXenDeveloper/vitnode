import { cn } from "cn";

import { Card } from "@/components/ui/card";

import type { HomeContent, HomeItem } from "./content";

import { sectionId } from "./content";
import { SiteIcon } from "./site-icon";

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-foreground text-2xl font-semibold tracking-tight text-balance">
    {children}
  </h2>
);

const Item = ({ icon, name, price, text }: HomeItem) => (
  <Card className="h-full gap-3 p-5" render={<li />}>
    {icon === undefined ? null : (
      <span className="text-primary bg-primary/10 flex size-11 items-center justify-center rounded-xl">
        <SiteIcon className="size-6 text-2xl" name={icon} />
      </span>
    )}
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-foreground text-lg font-semibold">{name}</h3>
      {price === undefined ? null : (
        <p className="text-primary font-semibold tabular-nums">{price}</p>
      )}
    </div>
    {text === undefined ? null : (
      <p className="text-muted-foreground leading-relaxed text-pretty">
        {text}
      </p>
    )}
  </Card>
);

/**
 * What a business offers, as cards: products with prices, services, classes or
 * the people behind it.
 *
 * @example
 * ```tsx
 * <Offer
 *   items={[{ icon: "bread", name: "Country loaf", price: "€6.50" }]}
 *   title="What we bake"
 * />
 * ```
 */
export const Offer = ({
  items,
  title,
}: {
  items: readonly HomeItem[];
  title: string;
}) => (
  <section className="flex scroll-mt-24 flex-col gap-6" id={sectionId(title)}>
    <SectionTitle>{title}</SectionTitle>
    <ul
      className={cn(
        "grid gap-4 sm:grid-cols-2",
        // Four fill two rows of two; other numbers leave no lonely card.
        items.length % 4 === 0
          ? "lg:grid-cols-4"
          : items.length > 2 && "lg:grid-cols-3",
      )}
    >
      {items.map(item => (
        <Item key={item.name} {...item} />
      ))}
    </ul>
  </section>
);

/** The sections of {@link HomeContent}, in their order. */
export const HomeSections = ({ sections }: Pick<HomeContent, "sections">) =>
  Object.entries(sections ?? {}).map(([title, content]) =>
    typeof content === "string" ? (
      <section
        className="grid scroll-mt-24 gap-4 lg:grid-cols-[1fr_2fr] lg:gap-10"
        id={sectionId(title)}
        key={title}
      >
        <SectionTitle>{title}</SectionTitle>
        <div className="text-foreground/80 flex max-w-2xl flex-col gap-4 text-lg leading-relaxed text-pretty">
          {content
            .trim()
            .split(/\n\s*\n/)
            .map(paragraph => (
              <p key={paragraph}>{paragraph}</p>
            ))}
        </div>
      </section>
    ) : (
      <Offer items={content} key={title} title={title} />
    ),
  );
