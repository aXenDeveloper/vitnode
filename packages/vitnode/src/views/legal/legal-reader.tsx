import type {
  LegalDocumentKind,
  LegalVersionDetail,
  LegalVersionSummary,
} from "@vitnode/api/lib/legal";

import {
  CaretDownIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  GitDiffIcon,
  TextAlignLeftIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { richTextNodeElement } from "@vitnode/api/content/rich-text";
import {
  legalComparePath,
  legalDocumentPath,
  legalVersionPath,
} from "@vitnode/api/lib/legal";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { RichTextNodeRenderer } from "@/components/rich-text";
import type { TableOfContentsHeading } from "@/components/table-of-contents";

import { RichTextContent } from "@/components/rich-text";
import { TableOfContents } from "@/components/table-of-contents";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { TooltipGroup, TooltipWithContent } from "@/components/ui/tooltip";
import { lineIcon } from "@/lib/line-icon";

import type { LegalOutline } from "./legal-outline";

import { formatLegalDate, formatLegalDay } from "./format";
import { LegalFallbackNotice } from "./legal-fallback-notice";
import { legalOutline } from "./legal-outline";
import { LegalStatusBadge } from "./legal-status-badge";
import { LegalPrintButton } from "./print-button";

const ClockCounterClockwiseLineIcon = lineIcon(ClockCounterClockwiseIcon);
const TextAlignLeftLineIcon = lineIcon(TextAlignLeftIcon);

const KINDS: LegalDocumentKind[] = ["terms", "privacy"];

const NAV_ITEM =
  "flex min-h-9 pointer-coarse:min-h-11 items-center gap-2 rounded-md px-2 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const navItemClassName = (current: boolean) =>
  cn(
    NAV_ITEM,
    current
      ? "bg-foreground/5 text-foreground"
      : "text-muted-foreground hover:text-foreground",
  );

const NavLabel = ({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon: typeof TextAlignLeftIcon;
}) => (
  <p className="text-muted-foreground flex items-center gap-2 text-sm">
    <Icon aria-hidden="true" className="size-4 shrink-0" weight="duotone" />
    {children}
  </p>
);

const headingRenderer =
  (outline: LegalOutline): RichTextNodeRenderer =>
  ({ children, node }) => {
    const element = richTextNodeElement(node);
    const tag = element?.tag ?? "h2";

    return React.createElement(
      tag,
      {
        className: cn(
          "focus-visible:outline-ring scroll-mt-28 text-balance focus-visible:outline-2 focus-visible:outline-offset-4",
          tag === "h3"
            ? "mt-6! mb-2! text-base! font-semibold!"
            : "mt-10! mb-3! text-xl! leading-snug! font-semibold! tracking-tight!",
        ),
        id: outline.headingId(node),
        style: element?.style,
        tabIndex: -1,
      },
      children,
    );
  };

/** The public versions (effective and upcoming), each with its date in a tooltip. */
const LegalVersionsNav = ({
  current,
  kind,
  versions,
}: {
  current: number;
  kind: LegalDocumentKind;
  versions: LegalVersionSummary[];
}) => {
  const t = useTranslations("core.legal");
  const locale = useLocale();

  return (
    <nav aria-label={t("versions")} className="flex flex-col gap-3">
      <NavLabel icon={ClockCounterClockwiseLineIcon}>{t("versions")}</NavLabel>
      {/* One shared tooltip glides between the rows instead of reopening. */}
      <TooltipGroup side="right">
        <ul className="-mx-2 flex flex-col" data-page-transition="fade">
          {versions.map(item => (
            <li key={item.id}>
              <TooltipWithContent
                text={t(
                  item.status === "upcoming"
                    ? "takes_effect"
                    : "effective_since",
                  { date: formatLegalDay(item.effectiveAt, locale) },
                )}
              >
                <Link
                  aria-current={item.version === current ? "page" : undefined}
                  className={navItemClassName(item.version === current)}
                  to={legalVersionPath(kind, item.version)}
                >
                  <span className="tabular-nums">
                    {t("version", { version: item.version })}
                  </span>
                  <span className="ms-auto">
                    <LegalStatusBadge status={item.status} />
                  </span>
                </Link>
              </TooltipWithContent>
            </li>
          ))}
        </ul>
      </TooltipGroup>
      {current > 1 ? (
        <Button
          className="h-auto min-h-9 w-full py-2 whitespace-normal pointer-coarse:min-h-11"
          nativeButton={false}
          render={<Link to={legalComparePath(kind, current)} />}
          size="sm"
          variant="outline"
        >
          <GitDiffIcon aria-hidden="true" weight="duotone" />
          {t("changes.button", { version: current })}
        </Button>
      ) : null}
    </nav>
  );
};

const LegalDocumentsNav = ({ kind }: { kind: LegalDocumentKind }) => {
  const t = useTranslations("core.legal");

  return (
    <nav aria-label={t("documents")} className="flex flex-col gap-3">
      <NavLabel icon={FileTextIcon}>{t("documents")}</NavLabel>
      <div className="-mx-2 flex flex-col" data-page-transition="fade">
        {KINDS.map(item => (
          <Link
            aria-current={item === kind ? "page" : undefined}
            className={navItemClassName(item === kind)}
            key={item}
            to={legalDocumentPath(item)}
          >
            {t(`kind.${item}`)}
          </Link>
        ))}
      </div>
    </nav>
  );
};

const OnThisPage = ({
  headings,
}: {
  headings: readonly TableOfContentsHeading[];
}) => {
  const t = useTranslations("core.legal");

  return (
    <nav aria-label={t("on_this_page")} className="flex flex-col gap-4">
      <NavLabel icon={TextAlignLeftLineIcon}>{t("on_this_page")}</NavLabel>
      <TableOfContents headings={headings} />
    </nav>
  );
};

const OnThisPageCollapsible = ({
  headings,
}: {
  headings: readonly TableOfContentsHeading[];
}) => {
  const t = useTranslations("core.legal");

  return (
    <Collapsible className="bg-card text-card-foreground rounded-lg border lg:hidden print:hidden">
      <CollapsibleTrigger className="group focus-visible:outline-ring flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-4 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2">
        <span className="flex items-center gap-2">
          <TextAlignLeftIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0"
          />
          {t("on_this_page")}
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className="text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-250 group-data-panel-open:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
        <nav aria-label={t("on_this_page")} className="px-4 pb-4">
          <TableOfContents headings={headings} />
        </nav>
      </CollapsibleContent>
    </Collapsible>
  );
};

/**
 * A public legal page: the text with a sticky side column (the public
 * versions with their status and a "What changed" button, both documents,
 * then "On this page"). On phones the contents fold into a collapsible above the
 * text and the versions follow it. Print-friendly.
 */
export const LegalReader = ({
  document,
  kind,
  notice,
  versions,
}: {
  document: LegalVersionDetail;
  kind: LegalDocumentKind;
  /** Shown above the header, e.g. the upcoming-version notice. */
  notice?: React.ReactNode;
  /** The public versions, newest first. */
  versions: LegalVersionSummary[];
}) => {
  const t = useTranslations("core.legal");
  const locale = useLocale();
  const outline = React.useMemo(
    () => legalOutline(document.body),
    [document.body],
  );
  const nodes = React.useMemo(
    () => ({ heading: headingRenderer(outline) }),
    [outline],
  );
  const hasContents = outline.headings.length > 1;
  const versionsNav = (
    <LegalVersionsNav
      current={document.version}
      kind={kind}
      versions={versions}
    />
  );

  return (
    <div className="container mx-auto grid max-w-6xl gap-10 px-4 pt-10 pb-24 lg:grid-cols-[14rem_minmax(0,1fr)] print:block print:max-w-none print:p-0">
      <aside className="hidden lg:block print:hidden">
        {/* The contents list goes last: its length changes with the
          version, so anything under it would jump when switching versions. */}
        <div className="sticky top-24 flex max-h-[calc(100dvh-7rem)] max-w-60 scroll-py-3 flex-col gap-8 overflow-y-auto overscroll-contain px-2 py-1">
          {versionsNav}
          <LegalDocumentsNav kind={kind} />
          {hasContents ? <OnThisPage headings={outline.headings} /> : null}
        </div>
      </aside>

      <article
        className="flex min-w-0 flex-col gap-6 wrap-anywhere"
        lang={document.languageCode}
      >
        {notice}
        <header className="flex flex-col gap-3 border-b pb-6">
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                {t("version", { version: document.version })}
                <LegalStatusBadge status={document.status} />
              </span>
              <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
                {document.title}
              </h1>
            </div>
            <LegalPrintButton />
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t(
              document.status === "upcoming"
                ? "takes_effect"
                : "effective_since",
              { date: formatLegalDate(document.effectiveAt, locale) },
            )}
          </p>
        </header>

        {hasContents ? (
          <OnThisPageCollapsible headings={outline.headings} />
        ) : null}

        {document.isFallback ? (
          <LegalFallbackNotice languageCode={document.languageCode} />
        ) : null}

        {document.summary ? (
          <section
            aria-label={t("summary")}
            className="bg-muted/60 flex flex-col gap-1 rounded-lg px-4 py-3"
          >
            <h2 className="text-sm font-semibold">{t("summary")}</h2>
            <p className="text-sm leading-relaxed text-pretty whitespace-pre-line">
              {document.summary}
            </p>
          </section>
        ) : null}

        <RichTextContent
          className="max-w-prose text-base leading-relaxed [&_p]:my-3"
          content={document.body}
          nodes={nodes}
          zoomImages={false}
        />

        <div className="mt-6 border-t pt-8 lg:hidden print:hidden">
          {versionsNav}
        </div>
      </article>
    </div>
  );
};
