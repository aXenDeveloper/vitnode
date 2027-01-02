import { Navigate } from "@tanstack/react-router";
import { humanize } from "@vitnode/api/features/columns";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Card, CardContent } from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";

import type { AnyRow, FeatureRelation, FeatureTable } from "./types";

import { AddToCart, CartButtons, useCarts } from "./cart";
import {
  StaffContext,
  useFeatureSite,
  useFeatureView,
  useTableView,
  useViewer,
} from "./context";
import { Action, Create } from "./controls";
import { useFeatureRows } from "./data";
import {
  Averages,
  RelationControls,
  RepliesOf,
  useIsRatingOnly,
  useRelations,
} from "./relations";
import { Author, RowMenu, WinnerBadge } from "./row-menu";
import { RowImage, Values } from "./rows";
import {
  hasDecision,
  headingOf,
  imageColumnOf,
  isOneClick,
  isOnPage,
  isPrivateTable,
} from "./values";

/** The page of the feature that lists a row, to go back to. */
const useListOf = (table: string, row: AnyRow | undefined) => {
  const { pages, view } = useFeatureSite();
  const page =
    row &&
    pages
      .filter(other => other.table === table && isOnPage(view, other, row))
      // A page for some of the rows before the one for the rest.
      .toSorted(
        (a, b) => Object.keys(b.where).length - Object.keys(a.where).length,
      )
      .at(0);
  const title = view.pages.find(({ name }) => name === page?.name)?.title;

  return page === undefined || title === undefined
    ? { href: `/${view.name}`, label: view.title }
    : { href: `/${view.name}/${page.name}`, label: title };
};

/** A relation that is more than a button: a heading, its rows and the form. */
const RelationSection = ({ relation }: { relation: FeatureRelation }) => {
  const view = useTableView(relation);
  const viewer = useViewer();
  const isOwnOnly = view.columns[relation.parent.key].own === true;
  const canAdd =
    !relation.closed &&
    // That takes one click, next to the title.
    !isOneClick(view, relation.parent.key) &&
    (relation.can || relation.why !== null || (!viewer && !isOwnOnly));
  // Nothing to read, and nothing to do about it.
  if (relation.items.length === 0 && (isPrivateTable(view) || !canAdd)) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold text-balance">
        {humanize(relation.name)}
      </h2>
      <Card variant="secondary">
        <CardContent>
          <RepliesOf canAdd={!isPrivateTable(view)} relation={relation} />
        </CardContent>
      </Card>
    </section>
  );
};

const RelationAside = ({ relation }: { relation: FeatureRelation }) => {
  const view = useTableView(relation);
  const isRatingOnly = useIsRatingOnly(relation);
  if (isPrivateTable(view)) return <Create in={relation} />;

  return isRatingOnly || isOneClick(view, relation.parent.key) ? (
    <div className="w-full">
      <RelationControls relation={relation} />
    </div>
  ) : null;
};

/** Everything about one row: what its card leaves out, and what belongs to it. */
const WholeRow = ({ row, table }: { row: AnyRow; table: FeatureTable }) => {
  const feature = useFeatureView();
  const view = useTableView(table);
  const title = headingOf(feature, table.name, row);
  const back = useListOf(table.name, row);
  const relations = useRelations(table, row);
  const carts = useCarts(table.name);
  const image = imageColumnOf(view);
  const actions = Object.keys(view.actions).filter(name => row.can[name]);
  const sections = relations.filter(relation => {
    const child = feature.tables[relation.name];
    const asksMore = child.createFields.some(
      key =>
        key !== relation.parent.key && child.columns[key].kind !== "rating",
    );

    return (
      asksMore ||
      isPrivateTable(child) ||
      // Who may accept or decline people, or take them out.
      (hasDecision(child) &&
        relation.items.some(
          item => item.can.remove && item.id !== relation.mine,
        ))
    );
  });

  return (
    <article
      className="container mx-auto flex max-w-5xl flex-col px-4 py-6 md:py-10"
      data-feature={feature.name}
    >
      <PageTitle
        back={back}
        desc={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <WinnerBadge row={row} />
            {view.create !== "staff" && (
              <>
                <Author row={row} table={table} />
                <DateFormat date={row.createdAt} />
              </>
            )}
            <RowMenu row={row} table={table} title={title} />
          </span>
        }
        h1={title}
      >
        {carts.length > 0 && <CartButtons />}
      </PageTitle>
      <div className="flex flex-col gap-10">
        <div
          className={cn(
            // A row can have nothing but its title.
            "grid items-start gap-6 not-has-[span,p,dd,button,a,img,svg]:hidden",
            image !== undefined && "md:grid-cols-[3fr_2fr]",
          )}
        >
          {image !== undefined && (
            <RowImage className="rounded-xl" of={table} priority row={row} />
          )}
          <div className="flex flex-col gap-5">
            <Averages relations={relations} />
            <Values
              hide={image === undefined ? [] : [image]}
              of={table}
              row={row}
            />
            <div className="flex flex-wrap items-center gap-3 empty:hidden">
              {carts.map(cart => (
                <AddToCart
                  cart={cart}
                  key={cart.name}
                  row={row}
                  table={table}
                />
              ))}
              {relations.map(relation => (
                <RelationAside key={relation.name} relation={relation} />
              ))}
              {actions.map(name => (
                <Action do={name} in={table} key={name} row={row} />
              ))}
            </div>
          </div>
        </div>
        {sections.map(relation => (
          <RelationSection key={relation.name} relation={relation} />
        ))}
      </div>
    </article>
  );
};

/** The page of one row, for a table with `rowPages`. */
export const RowPage = ({ id, table }: { id: string; table: string }) => {
  const view = useFeatureView();
  const t = useTranslations("core.features");
  const of = { feature: view.name, name: table };
  const { rows, staff } = useFeatureRows(view, of, { id });
  const list = useListOf(table, rows[0]);
  // Deleted while it was open.
  if (rows.length === 0) {
    return (
      <>
        <p className="sr-only">{t("empty")}</p>
        <Navigate replace to={list.href} />
      </>
    );
  }

  return (
    <StaffContext value={staff}>
      <WholeRow row={rows[0]} table={of} />
    </StaffContext>
  );
};
