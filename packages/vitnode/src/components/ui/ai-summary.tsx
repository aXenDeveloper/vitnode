import { CaretDownIcon, SparkleIcon } from "@phosphor-icons/react/ssr";
import React from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "./card";
import { EmptyMessage } from "./empty";

export interface AiSummarySection {
  id: string;
  items: readonly {
    id: React.Key;
    /** Inline links or buttons that open the original sources. */
    sources?: React.ReactNode;
    text: React.ReactNode;
  }[];
  title: React.ReactNode;
}

export interface AiSummaryProps {
  /** An independent header control, such as a dismiss button. */
  action?: React.ReactNode;
  className?: string;
  defaultOpen?: boolean;
  description?: React.ReactNode;
  emptyState: React.ReactNode;
  footer?: React.ReactNode;
  sections: readonly AiSummarySection[];
  title: string;
}

/** A disclosure for generated highlights. Consumers supply localized copy and source navigation. */
export function AiSummary({
  action,
  className,
  defaultOpen = true,
  description,
  emptyState,
  footer,
  sections,
  title,
}: AiSummaryProps) {
  const titleId = React.useId();
  const contentId = React.useId();
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const visible = sections.filter(section => section.items.length > 0);

  return (
    <Card
      aria-labelledby={titleId}
      className={className}
      render={<section />}
      size="sm"
    >
      <CardHeader>
        <CardIcon>
          <SparkleIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />} id={titleId}>
          <button
            aria-controls={contentId}
            aria-expanded={isOpen}
            className="focus-visible:outline-ring group flex w-full cursor-pointer items-center gap-2 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => setIsOpen(open => !open)}
            type="button"
          >
            {title}
            <CaretDownIcon
              aria-hidden
              className="text-muted-foreground size-3.5 shrink-0 group-aria-expanded:rotate-180 motion-safe:transition-transform"
            />
          </button>
        </CardTitle>
        {description && (
          <CardDescription className="text-xs tabular-nums">
            {description}
          </CardDescription>
        )}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <div data-slot="ai-summary-content" hidden={!isOpen} id={contentId}>
        <CardContent className="flex flex-col gap-3">
          {visible.length === 0 ? (
            <EmptyMessage
              illustration="discussion"
              icon={<SparkleIcon aria-hidden weight="duotone" />}
            >
              {emptyState}
            </EmptyMessage>
          ) : (
            visible.map(section => (
              <section className="flex flex-col gap-1" key={section.id}>
                <h4 className="font-medium">{section.title}</h4>
                <ul className="marker:text-primary flex list-disc flex-col gap-1.5 ps-4.5">
                  {section.items.map(item => (
                    <li key={item.id}>
                      {item.text}
                      {item.sources && (
                        <>
                          {" "}
                          <span className="inline-flex max-w-full flex-wrap gap-1 align-middle">
                            {item.sources}
                          </span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </CardContent>
        {footer && <CardFooter>{footer}</CardFooter>}
      </div>
    </Card>
  );
}
