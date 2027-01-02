import type { FeatureTableView } from "@vitnode/api/features/client";

import { CaretDownIcon, ListBulletsIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { HrefLink } from "@/tanstack/link/href-link";

import type { FeatureFilters } from "./data";
import type { AnyRow, FeatureTable } from "./types";

import { AddToCart, useCarts } from "./cart";
import {
  StaffContext,
  useFeatureSite,
  useFeatureView,
  useRows,
  useTableView,
  useViewer,
} from "./context";
import { Action, Create, Editable } from "./controls";
import { useFeatureFilters } from "./data";
import { defaultFilters, Filters, SortMenu } from "./filters";
import { Picture } from "./picture";
import {
  Averages,
  RelationControls,
  RelationSummary,
  useRelations,
} from "./relations";
import { Author, RowMenu, WinnerBadge } from "./row-menu";
import {
  childTablesOf,
  choiceLabel,
  FeatureValue,
  fieldOf,
  hasOwnPhotos,
  imageColumnOf,
  isOneClick,
  isPrivateTable,
  personOf,
  rowHrefOf,
  rowNumber,
  startsFromForm,
  subjectColumnOf,
  titleColumnOf,
  titleOf,
  winnersFirst,
} from "./values";

const LONG_TEXT = 500;
/** As many rows are seen at a glance, and need no search box. */
const FEW_ROWS = 8;

const hasLongText = ({ columns }: FeatureTableView): boolean =>
  Object.values(columns).some(
    ({ max = 0, multiline }) => multiline === true && max > LONG_TEXT,
  );

/**
 * The picture of a row: its photo, or a calm panel with the icon it names or
 * the feature's own.
 *
 * @example
 * ```tsx
 * <RowImage of={bikes} row={bike} />
 * ```
 */
export const RowImage = ({
  className,
  of: table,
  priority,
  row,
}: {
  className?: string;
  of: FeatureTable;
  /** The picture the page is about: loads first. */
  priority?: boolean;
  row: AnyRow;
}) => {
  const { icon, view } = useFeatureSite();
  const key = imageColumnOf(useTableView(table));

  return (
    <Picture
      alt={titleOf(view, table.name, row)}
      className={className}
      fallback={icon}
      priority={priority}
      value={key === undefined ? null : (fieldOf(row, key) as null | string)}
    />
  );
};

/** The columns of a row there is something to say about, without its title. */
const shownColumns = (
  view: FeatureTableView,
  row: AnyRow,
  hide: readonly string[],
) => {
  const title = subjectColumnOf(view) ?? titleColumnOf(view);

  return Object.entries(view.columns).filter(
    ([key]) =>
      key !== title &&
      !hide.includes(key) &&
      // What all visible rows have in common says nothing about this one.
      view.only[key] !== fieldOf(row, key) &&
      (key in view.only || fieldOf(row, key) !== false) &&
      !["", null, undefined].includes(fieldOf(row, key) as string),
  );
};

/** What the card around it shows already, or leaves to the row's own page. */
const OnCardContext = React.createContext<readonly string[]>([]);

/**
 * A row's values other than its title: choices, facts, then longer texts.
 * Inside a `RowCard` without the picture that the card shows.
 */
export const Values = ({
  hide = [],
  isShort = false,
  of: table,
  row,
}: {
  /** Columns the page shows itself. */
  hide?: readonly string[];
  /** Cuts longer texts to a few lines, for a card that leads to the whole. */
  isShort?: boolean;
  of: FeatureTable;
  row: AnyRow;
}) => {
  const t = useTranslations("core.features");
  const feature = useFeatureView();
  const view = useTableView(table);
  const onCard = React.useContext(OnCardContext);
  const shown = shownColumns(view, row, [...hide, ...onCard]);
  const choices = shown.filter(
    ([, { kind }]) => kind === "choice" || kind === "flag",
  );
  const pictures = shown.filter(([, { kind }]) => kind === "image");
  const texts = shown.filter(([, { multiline }]) => multiline);
  // A card says what it is about; the row's own page has the rest.
  const shownTexts = isShort ? texts.slice(0, 1) : texts;
  const hasHeadings = shownTexts.length > 1;
  const carts = shown.filter(([, { kind }]) => kind === "cart");
  const facts = shown.filter(
    entry =>
      !carts.includes(entry) &&
      !choices.includes(entry) &&
      !pictures.includes(entry) &&
      !texts.includes(entry),
  );
  if (shown.length === 0) return null;
  const valueOf = (key: string) => (
    <FeatureValue column={key} row={row} table={view} view={feature} />
  );

  return (
    <div className="flex flex-col gap-3">
      {choices.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {choices.map(([key, { kind, label }]) =>
            // What the form asks for is changed there: a short card only says it.
            kind === "choice" && isShort && view.createFields.includes(key) ? (
              <Badge key={key} variant="secondary">
                {choiceLabel(String(fieldOf(row, key)))}
              </Badge>
            ) : kind === "choice" ? (
              <Editable field={key} in={table} key={key} row={row} />
            ) : (
              <Badge
                key={key}
                variant={fieldOf(row, key) === true ? "info" : "outline"}
              >
                {fieldOf(row, key) === true ? label : `${label}: ${t("no")}`}
              </Badge>
            ),
          )}
        </div>
      )}
      {carts.map(([key]) => (
        <React.Fragment key={key}>{valueOf(key)}</React.Fragment>
      ))}
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {facts.map(([key, { label }]) => (
            <div className="flex flex-col" key={key}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="font-medium tabular-nums">{valueOf(key)}</dd>
            </div>
          ))}
        </dl>
      )}
      {shownTexts.map(([key, { label }]) => (
        <div className="flex flex-col gap-1" key={key}>
          {hasHeadings && <p className="font-semibold">{label}</p>}
          <p
            className={cn(
              "text-sm",
              isShort ? "line-clamp-3" : "whitespace-pre-line",
            )}
          >
            {valueOf(key)}
          </p>
        </div>
      ))}
      {pictures.map(([key]) => (
        <div key={key}>{valueOf(key)}</div>
      ))}
    </div>
  );
};

/**
 * One row as a card: its picture, title, author and time, the menu to edit and
 * delete it, its values, and what members can do with it. In a table with
 * `rowPages` it is short and leads to the row's own page. `children` replace
 * the values, `footer` the buttons.
 */
export const RowCard = ({
  children,
  footer,
  of: table,
  row,
  title: ownTitle,
}: {
  children?: React.ReactNode;
  footer?: React.ReactNode;
  of: FeatureTable;
  row: AnyRow;
  title?: React.ReactNode;
}) => {
  const feature = useFeatureView();
  const view = useTableView(table);
  const title = titleOf(feature, table.name, row);
  const relations = useRelations(table, row);
  const carts = useCarts(table.name);
  const href = rowHrefOf(feature, table.name, row);
  const image = imageColumnOf(view);
  // Neither an inbox nor a post by a member has a use for artwork where nobody
  // added a photo.
  const isPictureChosen =
    image !== undefined && (isPrivateTable(view) || hasOwnPhotos(view));
  const hasPicture =
    image !== undefined && (!isPictureChosen || !!fieldOf(row, image));
  const isShort = href !== undefined;
  const hide = [
    ...(image === undefined ? [] : [image]),
    // How many are left is on the product's own page, and "Sold out" here.
    ...(isShort ? carts.flatMap(({ column: { stock = [] } }) => stock) : []),
  ];
  const actions = isShort
    ? []
    : Object.keys(view.actions).filter(name => row.can[name]);
  // A row with no name to show goes by who wrote it.
  const isNamedByAuthor =
    ownTitle === undefined &&
    (subjectColumnOf(view) !== undefined ||
      (row.user !== null && title === rowNumber(row)));
  const name = isNamedByAuthor ? (
    <Author row={row} table={table} />
  ) : (
    (ownTitle ?? title)
  );
  const hasRating = relations.some(({ average }) => average !== null);
  const hasContent =
    children !== undefined ||
    hasRating ||
    shownColumns(view, row, hide).length > 0;
  const Relation = isShort ? RelationSummary : RelationControls;

  return (
    <Card
      className={cn(image !== undefined && "h-full")}
      interactive={isShort}
      render={<article />}
    >
      {hasPicture && <RowImage of={table} row={row} />}
      <CardHeader>
        <CardTitle render={<h3 />}>
          {href === undefined ? (
            name
          ) : (
            <HrefLink href={href}>
              {isNamedByAuthor ? (personOf(view, row)?.name ?? title) : name}
            </HrefLink>
          )}
        </CardTitle>
        <CardAction>
          <WinnerBadge row={row} />
          <RowMenu row={row} table={table} title={title} />
        </CardAction>
        {view.create !== "staff" && (
          <CardDescription className="flex flex-wrap items-center gap-x-2 text-xs">
            {row.user && !isNamedByAuthor && <Author row={row} table={table} />}
            <DateFormat date={row.createdAt} />
          </CardDescription>
        )}
      </CardHeader>
      {hasContent && (
        <CardContent className="flex flex-col gap-3">
          {hasRating && <Averages relations={relations} />}
          <OnCardContext value={hide}>
            {children ?? <Values isShort={isShort} of={table} row={row} />}
          </OnCardContext>
        </CardContent>
      )}
      {footer === undefined &&
      (relations.length > 0 || actions.length > 0 || carts.length > 0) ? (
        <CardFooter className="empty:hidden">
          {carts.map(cart => (
            <AddToCart cart={cart} key={cart.name} row={row} table={table} />
          ))}
          {relations.map(relation => (
            <Relation key={relation.name} relation={relation} />
          ))}
          {actions.map(action => (
            <Action do={action} in={table} key={action} row={row} />
          ))}
        </CardFooter>
      ) : (
        footer && <CardFooter>{footer}</CardFooter>
      )}
    </Card>
  );
};

/** Whether rows are added from the list itself, not from the row they refer to. */
export const startsFromList = (view: FeatureTableView): boolean =>
  Object.values(view.columns).every(
    ({ kind, optional }) =>
      kind !== "cart" && (kind !== "ref" || optional === true),
  );

/** How many columns the cards of a table take. */
const gridOf = (
  feature: Parameters<typeof childTablesOf>[0],
  table: string,
): null | string => {
  const view = feature.tables[table];
  const isShort = view.rowPages;
  if (imageColumnOf(view) === undefined) {
    return hasLongText(view) && !isShort
      ? "items-start"
      : "items-start md:grid-cols-2";
  }
  const hasReplies = childTablesOf(feature, table).some(
    child =>
      !isPrivateTable(feature.tables[child]) &&
      !Object.entries(feature.tables[child].columns).some(
        ([key, column]) =>
          column.table === table && isOneClick(feature.tables[child], key),
      ),
  );

  return hasReplies && !isShort
    ? "sm:grid-cols-2"
    : "sm:grid-cols-2 lg:grid-cols-3";
};

/**
 * A table's rows, with filters, the orders to choose from, the button to add
 * one, an empty state and "Show more". Without `children`, each row is a
 * {@link RowCard}.
 *
 * Rows only the author reads are headed "Your …" for members and left out for
 * guests.
 *
 * @example
 * ```tsx
 * <Rows filters={["status"]} of={ideas} title="Ideas">
 *   {idea => <RowCard of={ideas} row={idea}>{idea.status}</RowCard>}
 * </Rows>
 * ```
 */
export const Rows = <Row extends AnyRow>({
  add = true,
  children,
  className,
  filters,
  of: table,
  search,
  title,
  where,
}: {
  /** `false` leaves out the button that adds a row. */
  add?: boolean;
  children?: (row: Row) => React.ReactNode;
  /** The grid's classes, e.g. `"sm:grid-cols-3"`. */
  className?: string;
  /** Choice columns to filter by; the first three unless set, `[]` for none. */
  filters?: readonly (keyof Row & string)[];
  of: FeatureTable<Row>;
  /** A search box over the text columns; with more than a few rows unless set. */
  search?: boolean;
  /** A heading over the list. Left out, the page's own title is enough. */
  title?: string;
  /** Only rows with these values, e.g. `{ status: "open" }`. */
  where?: FeatureFilters;
}) => {
  const t = useTranslations("core.features");
  const viewer = useViewer();
  const { page, view: feature } = useFeatureSite();
  const view = useTableView(table);
  const { hasMore, isLoadingMore, loadMore, rows, staff } = useRows(
    table,
    where,
  );
  const [{ sort: _sort, ...active }] = useFeatureFilters(table.name);
  if (!viewer && isPrivateTable(view)) return null;

  const by = filters ?? defaultFilters(feature.tables, table.name);
  const isFiltered = Object.keys(active).length > 0;
  const hasSearch =
    search ??
    ((hasMore || rows.length > FEW_ROWS || active.search !== undefined) &&
      Object.values(view.columns).some(({ kind }) => kind === "text"));
  const hasTools = rows.length > 0 || isFiltered;
  // One row has nothing to be picked from, but every day has its appointments.
  const hasFilters =
    by.length > 0 &&
    (filters !== undefined ||
      rows.length > 1 ||
      hasMore ||
      isFiltered ||
      (staff && by.some(key => view.columns[key].slot)));
  // A page of its own is the place for them, whatever they belong to.
  const isOnPage = page !== undefined && startsFromForm(view);
  const create =
    add && (isOnPage || startsFromList(view)) ? <Create in={table} /> : null;
  // An empty list offers it in its own words.
  const addButton = hasTools ? create : null;

  return (
    <section className="flex flex-col gap-4">
      {title !== undefined && (
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-balance">{title}</h2>
          {addButton}
        </div>
      )}
      {hasTools && (
        <div className="flex flex-wrap items-center gap-3 empty:hidden">
          {(hasFilters || hasSearch) && (
            <Filters by={hasFilters ? by : []} of={table} search={hasSearch} />
          )}
          {(rows.length > 1 || isFiltered) && <SortMenu of={table} />}
          {title === undefined && addButton && (
            <div className="ms-auto">{addButton}</div>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListBulletsIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h3 />}>
              {isFiltered ? t("no_matches") : (view.labels.empty ?? t("empty"))}
            </EmptyTitle>
          </EmptyHeader>
          {!isFiltered && create ? <EmptyContent>{create}</EmptyContent> : null}
        </Empty>
      ) : (
        <div
          className={cn("grid gap-4", gridOf(feature, table.name), className)}
        >
          {winnersFirst(rows).map(row => (
            <StaffContext key={row.id} value={staff}>
              {children ? children(row) : <RowCard of={table} row={row} />}
            </StaffContext>
          ))}
        </div>
      )}
      {hasMore && (
        <Button
          className="self-center"
          isLoading={isLoadingMore}
          onClick={() => void loadMore()}
          variant="outline"
        >
          <CaretDownIcon aria-hidden />
          {t("show_more")}
        </Button>
      )}
    </section>
  );
};
