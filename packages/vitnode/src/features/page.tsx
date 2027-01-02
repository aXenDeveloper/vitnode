import { SignInIcon } from "@phosphor-icons/react/ssr";
import { humanize } from "@vitnode/api/features/columns";
import { listWhole } from "@vitnode/api/features/times";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageTitle } from "@/components/ui/page-title";
import { HrefLink } from "@/tanstack/link/href-link";

import { CartButtons } from "./cart";
import { useFeatureSite, useFeatureView, useRows, useViewer } from "./context";
import { InlineCreate, SignInLink } from "./controls";
import { pageFilterOf, useFeatureFilters, useFeatureRows } from "./data";
import { Rows, startsFromList } from "./rows";
import { isPrivateTable } from "./values";

/**
 * The frame of a feature's page: its title and description, and the site's
 * own width and spacing.
 */
export const FeaturePage = ({
  actions,
  children,
  description,
  tabs,
  title,
}: {
  /** Buttons beside the title. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** Defaults to the feature's `description`. */
  description?: React.ReactNode;
  /** Links under the title. */
  tabs?: React.ReactNode;
  /** Defaults to the feature's `title`. */
  title?: React.ReactNode;
}) => {
  const view = useFeatureView();

  return (
    // `vitnode check` names the buttons in it.
    <div
      className="container mx-auto flex max-w-5xl flex-col px-4 py-6 md:py-10"
      data-feature={view.name}
    >
      <PageTitle
        desc={description === undefined ? view.description : description}
        h1={title ?? view.title}
      >
        {actions}
        <CartButtons />
      </PageTitle>
      {tabs}
      <div className="flex flex-col gap-10">{children}</div>
    </div>
  );
};

const PrivateRows = ({ name }: { name: string }) => {
  const t = useTranslations("core.features");
  const { name: feature, tables } = useFeatureView();
  const table = { feature, name };
  const { creates, rows, staff } = useRows(table);
  const [filters] = useFeatureFilters(name);
  const title = humanize(name);
  // A team's own list has more in it than the viewer's.
  const mine = !["people", "staff"].includes(tables[name].read) && !staff;
  // Nothing of theirs to see, and nothing they could add from here.
  const isPointless =
    !staff &&
    rows.length === 0 &&
    Object.keys(filters).length === 0 &&
    tables[name].labels.empty === undefined &&
    (!creates || !startsFromList(tables[name]));
  if (isPointless) return null;

  return (
    <Rows
      of={table}
      title={mine ? t("yours", { name: title.toLowerCase() }) : title}
    />
  );
};

/**
 * A table anybody may write to and only staff read, such as a contact form:
 * the form for visitors, the list for staff.
 */
const Inbox = ({ isOnly, name }: { isOnly: boolean; name: string }) => {
  const t = useTranslations("core.features");
  const { name: feature, tables } = useFeatureView();
  const viewer = useViewer();
  const table = { feature, name };
  const { rows, staff } = useRows(table);
  const title = humanize(name);
  if (staff) return <Rows of={table} title={isOnly ? undefined : title} />;

  return (
    <>
      <section className="flex flex-col gap-4">
        {!isOnly && (
          <h2 className="text-lg font-semibold text-balance">
            {tables[name].labels.create ?? title}
          </h2>
        )}
        <InlineCreate in={table} />
      </section>
      {viewer && rows.length > 0 && (
        <Rows
          add={false}
          of={table}
          title={t("yours", { name: title.toLowerCase() })}
        />
      )}
    </>
  );
};

/** Shows a link to a page with rows only staff see to nobody else. */
const ForStaff = ({
  children,
  page,
  table,
}: {
  children: React.ReactNode;
  page: string;
  table: string;
}): React.ReactNode => {
  const view = useFeatureView();
  const { staff } = useFeatureRows(
    view,
    { feature: view.name, name: table },
    pageFilterOf(view, table, page),
  );

  return staff ? children : null;
};

/** Links between a feature's pages; nothing when it has one. */
const PageTabs = () => {
  const { page, view } = useFeatureSite();
  const viewer = useViewer();
  const isForStaff = (table: string) =>
    !view.tables[table].guests && view.tables[table].read === "staff";
  const pages = view.pages.filter(
    ({ name, table }) => viewer !== null || name === page || !isForStaff(table),
  );
  if (pages.length === 0) return null;
  const tabs = [
    {
      href: `/${view.name}`,
      name: undefined,
      table: undefined,
      title: view.title,
    },
    ...pages.map(({ name, table, title }) => ({
      href: `/${view.name}/${name}`,
      name,
      table: name !== page && isForStaff(table) ? table : undefined,
      title,
    })),
  ];

  return (
    <nav aria-label={view.title} className="mb-6 max-w-full">
      <ul className="bg-muted no-scrollbar flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg p-0.75">
        {tabs.map(({ href, name, table, title }) => {
          const tab = (
            <li className="shrink-0" key={href}>
              <HrefLink
                aria-current={name === page ? "page" : undefined}
                className={cn(
                  "focus-visible:outline-ring flex h-7.5 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:h-9.5",
                  name === page
                    ? "bg-card dark:bg-input shadow-segment text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                href={href}
              >
                {title}
              </HrefLink>
            </li>
          );
          if (name === undefined || table === undefined) return tab;

          return (
            <React.Suspense fallback={null} key={href}>
              <ForStaff page={name} table={table}>
                {tab}
              </ForStaff>
            </React.Suspense>
          );
        })}
      </ul>
    </nav>
  );
};

/**
 * The page of a feature without a `page.tsx`: every table people add to
 * directly, and the ones only their author or staff read.
 */
export const BuiltInPage = () => {
  const { pages } = useFeatureSite();
  const { name: feature, tables, title } = useFeatureView();
  const shown = Object.entries(tables).filter(
    ([name, view]) =>
      (startsFromList(view) || isPrivateTable(view)) && !listWhole(pages, name),
  );

  return (
    <FeaturePage tabs={<PageTabs />}>
      {shown.map(([name, view]) =>
        view.guests && startsFromList(view) ? (
          <Inbox isOnly={shown.length === 1} key={name} name={name} />
        ) : isPrivateTable(view) ? (
          <PrivateRows key={name} name={name} />
        ) : (
          <Rows
            key={name}
            of={{ feature, name }}
            title={
              shown.length > 1 && humanize(name) !== title
                ? humanize(name)
                : undefined
            }
          />
        ),
      )}
    </FeaturePage>
  );
};

/** A page with rows only their author sees, for somebody who could be one. */
const SignInFirst = ({ title }: { title: string }) => {
  const t = useTranslations("core");

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SignInIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle render={<h2 />}>
          {t("features.sign_in", { name: title })}
        </EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <SignInLink>
          <SignInIcon aria-hidden />
          {t("global.login")}
        </SignInLink>
      </EmptyContent>
    </Empty>
  );
};

/** One of a feature's other `pages`: the rows that belong on it. */
export const BuiltInSubPage = () => {
  const { page, pages, view } = useFeatureSite();
  const viewer = useViewer();
  const shown = view.pages.find(({ name }) => name === page);
  if (!shown) return null;
  const { where = {} } = pages.find(({ name }) => name === page) ?? {};
  // What is added to a part of a table starts on the main page, except for
  // dates: a new one is mostly still to come.
  const takesNew = Object.values(where).every(value => value === "upcoming");

  return (
    <FeaturePage
      description={shown.description ?? null}
      tabs={<PageTabs />}
      title={shown.title}
    >
      {!viewer && isPrivateTable(view.tables[shown.table]) ? (
        <SignInFirst title={shown.title} />
      ) : (
        <Rows add={takesNew} of={{ feature: view.name, name: shown.table }} />
      )}
    </FeaturePage>
  );
};
