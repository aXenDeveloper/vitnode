import {
  ChatCircleIcon,
  ListBulletsIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import {
  AvatarGroup,
  AvatarGroupCount,
  AvatarGroupItem,
} from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HrefLink } from "@/tanstack/link/href-link";

import type { AnyRow, FeatureRelation, FeatureTable } from "./types";

import {
  useFeatureSite,
  StaffContext,
  useFeatureView,
  useTableView,
  useViewer,
} from "./context";
import { Action, Create, EditDialog, Rate, Toggle } from "./controls";
import { Picture } from "./picture";
import { Author, RowMenu, WinnerBadge } from "./row-menu";
import { Stars } from "./stars";
import {
  childTablesOf,
  choiceLabel,
  countLabel,
  FeatureValue,
  fieldOf,
  hasOwnPhotos,
  imageColumnOf,
  isOneClick,
  isPrivateTable,
  isSettled,
  mayChange,
  personOf,
  ratingColumnOf,
  referredBy,
  rowHrefOf,
  subjectColumnOf,
  titleColumnOf,
  titleOf,
  winnersFirst,
} from "./values";

const MAX_FACES = 5;

/** The rows of other tables that came with a row. */
export const useRelations = (
  { name }: FeatureTable,
  row: AnyRow,
): FeatureRelation[] =>
  childTablesOf(useFeatureView(), name).flatMap(child => {
    const relation = (row as unknown as Record<string, FeatureRelation>)[child];

    return relation ? [relation] : [];
  });

/** Who is in a relation, as faces with names, and how many places are taken. */
export const People = ({ in: relation }: { in: FeatureRelation }) => {
  const t = useTranslations("core.features");
  const format = useFormatter();
  const view = useTableView(relation);
  // Who waits for an answer is only shown to those who give it.
  const settled = relation.items.filter(item => isSettled(view, item));
  const count = relation.count - (relation.items.length - settled.length);
  const people = settled.flatMap(item => {
    const user = personOf(view, item);

    return user ? [{ id: item.id, user }] : [];
  });
  const more = count - Math.min(people.length, MAX_FACES);

  if (count === 0 && relation.max === null) return null;

  return (
    <div className="flex items-center gap-2">
      {people.length > 0 && (
        <AvatarGroup>
          {people.slice(0, MAX_FACES).map(({ id, user }) => (
            <AvatarGroupItem key={id} label={user.fullName ?? user.name}>
              <Avatar
                className="ring-card ring-2"
                data-slot="avatar"
                size={28}
                user={user}
              />
            </AvatarGroupItem>
          ))}
          {more > 0 && people.length > MAX_FACES ? (
            <AvatarGroupCount className="size-7">
              +{format.number(more)}
            </AvatarGroupCount>
          ) : null}
        </AvatarGroup>
      )}
      <span className="text-muted-foreground text-sm tabular-nums">
        {relation.max === null
          ? format.number(count)
          : t("places", { count: relation.taken, max: relation.max })}
      </span>
    </div>
  );
};

/** The picture of a row, or of what it refers to: an entry shows what was entered. */
const ReplyPicture = ({
  parentKey,
  row,
  table,
}: {
  parentKey: string;
  row: AnyRow;
  table: FeatureTable;
}) => {
  const { icon, view } = useFeatureSite();
  const { columns } = view.tables[table.name];
  const pictured = [
    { name: table.name, of: row },
    ...Object.entries(columns).flatMap(([key, column]) => {
      const referred = referredBy(row, key);

      return column.table !== undefined && key !== parentKey && referred
        ? [{ name: column.table, of: referred }]
        : [];
    }),
  ].find(
    ({ name, of }) =>
      imageColumnOf(view.tables[name]) !== undefined &&
      // A photo somebody added stands under their text.
      !(of === row && hasOwnPhotos(view.tables[name])),
  );
  if (!pictured) return null;
  const key = imageColumnOf(view.tables[pictured.name]) ?? "";

  return (
    <Picture
      alt={titleOf(view, pictured.name, pictured.of)}
      className="w-20 shrink-0 sm:w-28"
      fallback={icon}
      isSmall
      value={fieldOf(pictured.of, key) as null | string}
    />
  );
};

const ReplyValue = ({
  column,
  row,
  table,
}: {
  column: string;
  row: AnyRow;
  table: FeatureTable;
}) => {
  const feature = useFeatureView();
  const view = useTableView(table);
  const { kind, label, table: target } = view.columns[column];
  const value = (
    <FeatureValue column={column} row={row} table={view} view={feature} />
  );
  if (["", false, null, undefined].includes(fieldOf(row, column) as string)) {
    return null;
  }

  switch (kind) {
    case "choice":
      return (
        <Badge className="self-start" variant="secondary">
          {choiceLabel(String(fieldOf(row, column)))}
        </Badge>
      );
    case "flag":
      return (
        <Badge className="self-start" variant="info">
          {label}
        </Badge>
      );
    case "image":
      return hasOwnPhotos(view) ? (
        <Picture
          alt={titleOf(feature, table.name, row)}
          className="max-w-xs"
          value={String(fieldOf(row, column))}
        />
      ) : null;
    case "rating":
      return null;
    case "member":
      return (
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">{label}:</span> {value}
        </p>
      );
    case "ref": {
      const referred = referredBy(row, column);
      const href =
        target !== undefined && referred
          ? rowHrefOf(feature, target, referred)
          : undefined;

      return (
        <p className="font-medium">
          {href === undefined ? (
            value
          ) : (
            <HrefLink className="hover:underline" href={href}>
              {value}
            </HrefLink>
          )}
        </p>
      );
    }
    case "cart":
      return value;
    case "text":
      return <p className="whitespace-pre-line">{value}</p>;
    case "date":
    case "datetime":
    case "int":
    case "number":
      return (
        <p className="tabular-nums">
          <span className="text-muted-foreground">{label}:</span> {value}
        </p>
      );
  }
};

/** One row under another: who wrote it, what it says, and votes for it. */
const Reply = ({
  relation,
  reply,
}: {
  relation: FeatureRelation;
  reply: AnyRow;
}) => {
  const feature = useFeatureView();
  const view = useTableView(relation);
  const rating = ratingColumnOf(view);
  const actions = Object.keys(view.actions).filter(name => reply.can[name]);
  const children = useRelations(relation, reply).filter(
    child =>
      child.name !== relation.name &&
      !isPrivateTable(feature.tables[child.name]),
  );
  const isToggle = (child: FeatureRelation) =>
    isOneClick(feature.tables[child.name], child.parent.key);
  const toggles = children.filter(isToggle);
  // With a page of its own, that is where replies to this one are.
  const href = rowHrefOf(feature, relation.name, reply);
  const talks =
    href === undefined ? [] : children.filter(child => !isToggle(child));
  const title = titleColumnOf(view);
  const linked =
    title !== undefined && view.columns[title].kind === "text"
      ? title
      : undefined;
  // Once there is a winner, more votes would only confuse.
  const isDecided = relation.items.some(({ isWinner }) => isWinner);
  // A closed contest says so once, not on every entry.
  const isVotedOn = (name: string) =>
    relation.items.some(
      item =>
        (item as unknown as Record<string, FeatureRelation>)[name]?.mine !==
        null,
    );

  return (
    <li className="flex items-start gap-3">
      <ReplyPicture
        parentKey={relation.parent.key}
        row={reply}
        table={relation}
      />
      <div className="text-foreground flex min-w-0 flex-1 flex-col gap-1.5 text-sm">
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <WinnerBadge row={reply} />
          <Author row={reply} table={relation} />
          <DateFormat date={reply.createdAt} />
          {rating !== undefined && (
            <Stars
              max={view.columns[rating].max}
              value={fieldOf(reply, rating) as null | number}
            />
          )}
        </div>
        {Object.keys(view.columns)
          .filter(
            key =>
              key !== relation.parent.key &&
              key !== subjectColumnOf(view) &&
              // What all visible rows have in common says nothing about this one.
              (!(key in view.only) || view.only[key] !== fieldOf(reply, key)),
          )
          .map(key =>
            href !== undefined && key === linked ? (
              <HrefLink
                className="self-start font-medium hover:underline pointer-coarse:py-3"
                href={href}
                key={key}
              >
                {String(fieldOf(reply, key))}
              </HrefLink>
            ) : (
              <ReplyValue column={key} key={key} row={reply} table={relation} />
            ),
          )}
        {(toggles.length > 0 || actions.length > 0 || talks.length > 0) && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {talks.map(child => (
              <HrefLink
                className="hover:underline pointer-coarse:py-3.5"
                href={href ?? ""}
                key={child.name}
              >
                <RelationSummary relation={child} />
              </HrefLink>
            ))}
            {toggles.map(child => (
              <React.Fragment key={child.name}>
                {((child.why === null && !child.closed) ||
                  isVotedOn(child.name)) &&
                  !isDecided && <Toggle in={child} variant="outline" />}
                <CountOf relation={child} />
              </React.Fragment>
            ))}
            {actions.map(name => (
              <Action do={name} in={relation} key={name} row={reply} />
            ))}
          </div>
        )}
      </div>
      <RowMenu
        row={reply}
        table={relation}
        title={titleOf(feature, relation.name, reply)}
      />
    </li>
  );
};

/** Changes what the viewer may only write once, such as their review. */
const EditOwn = ({ relation }: { relation: FeatureRelation }) => {
  const t = useTranslations("core.features");
  const feature = useFeatureView();
  const view = useTableView(relation);
  const [open, setOpen] = React.useState(false);
  const staff = React.use(StaffContext);
  const mine = relation.items.find(({ id }) => id === relation.mine);
  const fields = React.useMemo(
    () =>
      view.createFields.filter(
        key =>
          key !== relation.parent.key && (mayChange(view, key, staff) ?? true),
      ),
    [relation.parent.key, staff, view],
  );
  if (relation.can || !mine?.can.update || fields.length === 0) return null;

  return (
    <>
      <Button onClick={() => setOpen(true)} size="sm" variant="outline">
        <PencilSimpleIcon aria-hidden />
        {t("edit_yours")}
      </Button>
      <EditDialog
        fields={fields}
        onOpenChange={setOpen}
        open={open}
        row={mine}
        table={relation}
        title={titleOf(feature, relation.name, mine)}
      />
    </>
  );
};

/** {@link Replies}, or only the list of them. */
export const RepliesOf = ({
  canAdd = true,
  relation,
}: {
  canAdd?: boolean;
  relation: FeatureRelation;
}) => {
  const view = useTableView(relation);

  return (
    <div className="flex w-full flex-col gap-5">
      {relation.items.length > 0 && (
        <ul className="flex flex-col gap-5">
          {[
            // Who waits for an answer first.
            ...relation.items.filter(item => !isSettled(view, item)),
            ...winnersFirst(
              relation.items.filter(item => isSettled(view, item)),
            ),
          ].map(reply => (
            <Reply key={reply.id} relation={relation} reply={reply} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        <EditOwn relation={relation} />
        {canAdd && <Create in={relation} size="sm" variant="outline" />}
      </div>
    </div>
  );
};

/** The rows people wrote under another, like comments, with the form to add one. */
export const Replies = ({ in: relation }: { in: FeatureRelation }) => (
  <RepliesOf relation={relation} />
);

/** Whether a table asks for stars and nothing else. */
export const useIsRatingOnly = (relation: FeatureRelation): boolean => {
  const view = useTableView(relation);
  const rating = ratingColumnOf(view);

  return (
    rating !== undefined &&
    view.createFields.every(
      key => key === rating || key === relation.parent.key,
    )
  );
};

/** What a relation looks like when the page says nothing about it. */
export const RelationControls = ({
  relation,
}: {
  relation: FeatureRelation;
}) => {
  const view = useTableView(relation);
  const t = useTranslations("core.features");
  const viewer = useViewer();
  const isRatingOnly = useIsRatingOnly(relation);
  const canRate = viewer && (relation.can || relation.mine !== null);
  if (isPrivateTable(view)) return <Create in={relation} size="sm" />;
  if (isRatingOnly) {
    return (
      <div className="flex grow flex-wrap items-center justify-between gap-2">
        {/* The average is by the row's own values. */}
        {canRate && (
          <span className="text-muted-foreground text-sm">
            {view.labels.create ?? t("rate")}
          </span>
        )}
        <Rate in={relation} />
      </div>
    );
  }
  if (!isOneClick(view, relation.parent.key)) return <Replies in={relation} />;

  return (
    <div className="flex grow flex-wrap items-center justify-between gap-2">
      <People in={relation} />
      <div className="ms-auto">
        <Toggle in={relation} />
      </div>
    </div>
  );
};

/** How many rows a relation has, with its name. */
export const CountOf = ({
  className,
  relation,
}: {
  className?: string;
  relation: FeatureRelation;
}) => {
  const format = useFormatter();

  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex items-center gap-1 text-sm tabular-nums",
        className,
      )}
    >
      {countLabel(format.number(relation.count), relation.name)}
    </span>
  );
};

/** A relation in short, on a card that leads to the row's own page. */
export const RelationSummary = ({
  relation,
}: {
  relation: FeatureRelation;
}) => {
  const view = useTableView(relation);
  // The card has the average by its name, and the page has the rest.
  if (isPrivateTable(view) || ratingColumnOf(view) !== undefined) return null;
  if (isOneClick(view, relation.parent.key)) {
    return <RelationControls relation={relation} />;
  }
  const isTalk = Object.values(view.columns).some(({ multiline }) => multiline);
  const Icon = isTalk ? ChatCircleIcon : ListBulletsIcon;

  return (
    <span className="flex items-center gap-1.5">
      <Icon aria-hidden className="size-4" weight="duotone" />
      <CountOf className="text-xs" relation={relation} />
    </span>
  );
};

/** "★ 4.5 (12)" for every table of ratings a row has. */
export const Averages = ({
  relations,
}: {
  relations: readonly FeatureRelation[];
}) =>
  relations.map(({ average, count, name }) => (
    <Stars count={count} key={name} value={average} />
  ));
