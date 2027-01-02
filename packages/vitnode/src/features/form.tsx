import type {
  FeatureTableView,
  FeatureView,
} from "@vitnode/api/features/client";
import type { ColumnSpec } from "@vitnode/api/features/columns";
import type { PublicPerson } from "@vitnode/api/lib/public-people";

import { useSelector } from "@tanstack/react-form";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { humanize, WEEKDAYS } from "@vitnode/api/features/columns";
import { dayLimits, todayIn, valueSchema } from "@vitnode/api/features/schema";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoForm, setFormFieldError } from "@/components/form/auto-form";
import { AutoFormFieldFrame } from "@/components/form/common/field-frame";
import { AutoFormDatePicker } from "@/components/form/fields/date-picker";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormUser } from "@/components/form/fields/input-users";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { parseDateString } from "@/components/ui/calendar-utils";
import { FormControl, useFormApi } from "@/components/ui/form";
import { middlewareConfigQueryOptions } from "@/tanstack/auth/middleware-config";

import type { FeatureFilters } from "./data";
import type { AnyRow, FeatureRelation, FeatureTable } from "./types";

import { useFeatureView, useViewer } from "./context";
import {
  featureListOptions,
  FeatureRequestError,
  findMembers,
  usePreview,
} from "./data";
import { PictureField } from "./picture-field";
import { SlotField } from "./slot-field";
import { StarsInput } from "./stars";
import {
  choiceLabel,
  FeatureValue,
  fieldOf,
  hasPassed,
  personIn,
  referredBy,
  titleOf,
} from "./values";

const MAX_CHOICES = "100";

/** Every row a reference may point to, as a list asks for them. */
const choicesOf = ({ where = {} }: ColumnSpec): FeatureFilters => ({
  ...Object.fromEntries(
    Object.entries(where).map(([key, value]) => [key, String(value)]),
  ),
  limit: MAX_CHOICES,
});

/** Finds members by name for a `member()` column. */
const MemberField = ({
  column,
  current,
  table,
  ...props
}: ItemAutoFormComponentProps & {
  column: ColumnSpec & { label: string };
  /** Who the edited row names now. */
  current: null | PublicPerson;
  table: string;
}) => {
  const { name } = useFeatureView();

  return (
    <AutoFormUser
      {...props}
      clearable={column.optional}
      description={column.hint}
      label={column.label}
      search={async term => {
        const people = await findMembers(name, table, term);

        return people.map(person => ({
          ...person,
          role: person.role ?? undefined,
        }));
      }}
      selected={
        current && { id: current.id, name: current.fullName ?? current.name }
      }
    />
  );
};

/** Who may add only to what is theirs is not offered the rest. */
const addableTo = (
  { tables }: FeatureView,
  child: string,
  rows: readonly AnyRow[],
): readonly AnyRow[] => {
  if (!["parentOwner", "people"].includes(tables[child]?.create)) return rows;
  const open = rows.filter(
    row =>
      (row as unknown as Record<string, FeatureRelation | undefined>)[child]
        ?.can,
  );

  return open.length > 0 ? open : rows;
};

/** Picks a row of the table a column refers to, by its title. */
const ReferenceField = ({
  child,
  column,
  current,
  renderAdd,
  ...props
}: ItemAutoFormComponentProps & {
  /** The table the form is for. */
  child: string;
  column: ColumnSpec & { label: string };
  /** What the edited row refers to, which `where` may leave out by now. */
  current?: AnyRow;
  /** The button that adds a row of a table, for who has none to choose. */
  renderAdd?: (table: string) => React.ReactNode;
}) => {
  const view = useFeatureView();
  const viewer = useViewer();
  const t = useTranslations("core.features");
  const table = column.table ?? "";
  const options = (filters?: FeatureFilters) =>
    featureListOptions(view.name, table, { ...choicesOf(column), ...filters });
  const all = useInfiniteQuery({ ...options(), enabled: !column.own });
  const own = useInfiniteQuery({
    ...options({ mine: "true" }),
    enabled: column.own === true,
  });
  const isStaff = own.data?.pages[0]?.staff === true;
  // Staff choose from everyone's.
  const everyones = useInfiniteQuery({
    ...options(),
    enabled: column.own === true && isStaff,
  });
  const { data, isPending } = column.own ? (isStaff ? everyones : own) : all;
  const listed = addableTo(view, child, data?.pages[0]?.rows ?? []).filter(
    row =>
      (column.own !== false || row.userId !== viewer?.id) &&
      !hasPassed(view, column, row),
  );
  const rows =
    !current || isPending || listed.some(({ id }) => id === current.id)
      ? listed
      : [current, ...listed];

  if (column.own && !isPending && rows.length === 0) {
    return (
      <AutoFormFieldFrame label={column.label}>
        <FormControl>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3 text-sm">
            <span className="text-muted-foreground">
              {t("none_of_yours", { name: humanize(table).toLowerCase() })}
            </span>
            {renderAdd?.(table)}
          </div>
        </FormControl>
      </AutoFormFieldFrame>
    );
  }

  return (
    <AutoFormSelect
      {...props}
      description={column.hint}
      disabled={isPending}
      label={column.label}
      labels={rows.map(row => ({
        label: titleOf(view, table, row),
        value: String(row.id),
      }))}
      otherProps={{
        ...props.otherProps,
        enum: rows.map(row => String(row.id)),
      }}
      placeholder={
        !isPending && rows.length === 0 ? t("nothing_to_choose") : undefined
      }
    />
  );
};

const fieldFor = (
  column: ColumnSpec & { label: string },
  {
    child,
    current,
    fixed,
    person,
    renderAdd,
    rowId,
    today,
  }: {
    child: string;
    current: AnyRow | undefined;
    fixed: Readonly<Record<string, unknown>>;
    rowId: number | undefined;
    person: null | PublicPerson;
    renderAdd: ((table: string) => React.ReactNode) | undefined;
    today: string;
  },
) => {
  const own = { description: column.hint, label: column.label };

  return (props: ItemAutoFormComponentProps) => {
    switch (column.kind) {
      case "choice":
        return (
          <AutoFormSelect
            {...props}
            {...own}
            labels={column.options?.map(value => ({
              label: choiceLabel(value),
              value,
            }))}
          />
        );
      case "date": {
        const { first, last } = dayLimits(column, today);
        const startMonth = first ? parseDateString(first) : undefined;
        const before = startMonth ? [{ before: startMonth }] : [];
        const end = last ? parseDateString(last) : undefined;

        return (
          <AutoFormDatePicker
            {...props}
            {...own}
            calendarProps={{
              disabled: [
                ...before,
                ...(end ? [{ after: end }] : []),
                ...(column.closed
                  ? [
                      {
                        dayOfWeek: column.closed.map(day =>
                          WEEKDAYS.indexOf(day),
                        ),
                      },
                    ]
                  : []),
              ],
              ...(startMonth ? { startMonth } : {}),
              ...(end ? { endMonth: end } : {}),
            }}
          />
        );
      }
      case "datetime":
        return column.slot ? (
          <SlotField
            {...props}
            column={column}
            fixed={fixed}
            rowId={rowId}
            table={child}
          />
        ) : (
          <AutoFormDateTime {...props} {...own} />
        );
      case "flag":
        return <AutoFormSwitch {...props} {...own} />;
      case "image":
        return <PictureField {...props} column={column} />;
      case "int":
      case "number":
        return (
          <AutoFormNumber
            {...props}
            {...own}
            // As in a list: 2024, but 12,345.
            format={column.kind === "int" ? { useGrouping: "min2" } : undefined}
            max={column.max}
            min={column.min}
            step={column.kind === "int" ? 1 : 10 ** -(column.decimals ?? 2)}
          />
        );
      case "member":
        return (
          <MemberField
            {...props}
            column={column}
            current={person}
            table={child}
          />
        );
      case "rating":
        return (
          <AutoFormFieldFrame {...own} isOptional={props.otherProps.isOptional}>
            <FormControl>
              <StarsInput
                label={column.label}
                max={column.max}
                onChange={props.field.onChange}
                value={(props.field as { value?: null | number }).value ?? null}
              />
            </FormControl>
          </AutoFormFieldFrame>
        );
      case "cart":
        // Filled from the cards of what it holds, see `cart.tsx`.
        return null;
      case "ref":
        return column.by !== undefined ? (
          <AutoFormInput {...props} {...own} />
        ) : (
          <ReferenceField
            {...props}
            child={child}
            column={column}
            current={current}
            renderAdd={renderAdd}
          />
        );
      case "text":
        return column.multiline ? (
          <AutoFormTextarea {...props} {...own} />
        ) : (
          <AutoFormInput {...props} {...own} />
        );
    }
  };
};

const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === "";

/** Whether it is written in a box, which is empty and not missing. */
const isTyped = ({ by, kind }: ColumnSpec): boolean =>
  kind === "text" || by !== undefined;

/** The form's check of a column: the server's own, and a select's text for a reference. */
const formSchemaOf = (
  key: string,
  column: ColumnSpec & { label: string },
  today: string,
  current: ReturnType<typeof fieldOf>,
): z.ZodType => {
  // What is chosen from a list can't be wrong, only missing.
  const error = `${column.label} is required.`;
  const base =
    column.kind === "ref" && column.by === undefined
      ? z.string({ error })
      : column.kind === "choice"
        ? z.enum(column.options as [string, ...string[]], { error })
        : column.kind === "image"
          ? // The id of an upload, or what the edited row has.
            z.union([z.number(), z.string().min(1)], { error })
          : column.kind === "rating"
            ? z
                .int({ error })
                .min(1, error)
                .max(column.max ?? 5, error)
            : column.kind === "member"
              ? z.int({ error })
              : column.by !== undefined && column.optional
                ? z.union([z.literal(""), valueSchema(key, column, today)])
                : valueSchema(key, column, today);
  const schema: z.ZodType =
    column.optional && !isTyped(column)
      ? ["image", "int", "member", "number", "rating"].includes(column.kind)
        ? base.nullable().optional()
        : base.optional()
      : base;
  const preset =
    current ?? column.default ?? (column.kind === "flag" ? false : undefined);

  return isBlank(preset)
    ? isTyped(column) && column.optional
      ? schema.default("")
      : schema
    : schema.default(column.kind === "ref" ? String(preset) : preset);
};

/** The value the server takes: references as ids, an empty field as `null`. */
const sentValue = (column: ColumnSpec, value: unknown): unknown =>
  isBlank(value)
    ? null
    : column.kind === "ref" && column.by === undefined
      ? Number(value)
      : value;

/** What a row has in a column now, as the form starts with it. */
const currentValue = (row: AnyRow, key: string, { kind }: ColumnSpec) =>
  kind === "ref"
    ? referredBy(row, key)?.id
    : kind === "member"
      ? personIn(row, key)?.id
      : fieldOf(row, key);

/** The values to send: all of a new row, and only what changed in an old one. */
export const changedValues = (
  columns: Record<string, ColumnSpec>,
  values: Record<string, unknown>,
  row?: AnyRow,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const column = columns[key];
      const sent = sentValue(column, value);
      const isSame =
        row !== undefined &&
        sent === sentValue(column, currentValue(row, key, column));

      return isSame ? [] : [[key, sent]];
    }),
  );

/** A row that is not added yet: what the form does not ask for, and where it goes. */
interface PreviewOf {
  fixed?: Record<string, unknown>;
  table: FeatureTable;
}

/** What the server works out while the form is filled in: the total, or a wrong code. */
const Summary = ({
  children,
  fields,
  preview: { fixed, table },
}: {
  children?: React.ReactNode;
  fields: readonly string[];
  preview: PreviewOf;
}) => {
  const feature = useFeatureView();
  const view = feature.tables[table.name];
  const { form } = useFormApi();
  const values = useSelector(form.store, state => JSON.stringify(state.values));
  const input = React.useMemo(() => {
    const filled = JSON.parse(values) as Record<string, unknown>;

    return {
      ...Object.fromEntries(
        fields
          .map((key): [string, unknown] => [
            key,
            sentValue(view.columns[key], filled[key]),
          ])
          .filter(([, value]) => value !== null),
      ),
      ...fixed,
    };
  }, [fields, fixed, values, view]);
  const { data } = usePreview(table, input);
  const problems = Object.entries(data?.problems ?? {}).filter(([key]) =>
    fields.includes(key),
  );
  const totals = Object.entries(data?.values ?? {}).filter(
    ([, value]) => value !== null && value !== "",
  );
  if (!children && problems.length === 0 && totals.length === 0) return null;

  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      {problems.map(([key, message]) => (
        <p className="text-destructive text-sm" key={key}>
          {message}
        </p>
      ))}
      {children}
      {totals.length > 0 && (
        <dl className="flex flex-col gap-1">
          {totals.map(([key]) => (
            <div className="flex justify-between gap-3 font-semibold" key={key}>
              <dt>{view.columns[key].label}</dt>
              <dd className="tabular-nums">
                <FeatureValue
                  column={key}
                  row={data?.values as unknown as AnyRow}
                  table={view}
                  view={feature}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

/** A form for some of a table's columns, in the order they are declared. */
export const FeatureForm = ({
  fields,
  fixed,
  onSubmit,
  preview,
  renderAdd,
  row,
  submitLabel,
  summary,
  table,
}: {
  fields: readonly string[];
  /** What a new row has that the form does not ask for: what it belongs to. */
  fixed?: Readonly<Record<string, unknown>>;
  /** Gets every value of a new row, and the changed ones of an edited one. */
  onSubmit: (
    values: Record<string, unknown>,
    captchaToken: string,
  ) => Promise<void>;
  /** For a new row whose total the server can say beforehand. */
  preview?: PreviewOf;
  /** The button that adds a row of another table, for a choice without any. */
  renderAdd?: (table: string) => React.ReactNode;
  /** The row being edited. */
  row?: AnyRow;
  submitLabel: React.ReactNode;
  /** Shown over the button. */
  summary?: React.ReactNode;
  table: FeatureTableView;
}) => {
  const t = useTranslations("core.features");
  // Members passed the site's captcha when they signed up.
  const isGuest = useViewer() === null;
  const config = useQuery({
    ...middlewareConfigQueryOptions(),
    enabled: isGuest,
  });
  // Where the site is, as the server counts it.
  const feature = useFeatureView();
  const today = todayIn(feature.timeZone);
  const child =
    Object.keys(feature.tables).find(name => feature.tables[name] === table) ??
    "";
  const { formFields, formSchema } = React.useMemo(() => {
    return {
      formFields: fields.map(key => ({
        component: fieldFor(table.columns[key], {
          child,
          current: row && referredBy(row, key),
          fixed: fixed ?? {},
          person: row ? personIn(row, key) : null,
          renderAdd,
          rowId: row?.id,
          today,
        }),
        id: key,
      })),
      formSchema: z.object(
        Object.fromEntries(
          fields.map(key => {
            const column = table.columns[key];

            return [
              key,
              formSchemaOf(
                key,
                column,
                today,
                row && currentValue(row, key, column),
              ),
            ];
          }),
        ),
      ),
    };
    // The row is what it was when the form opened; a refresh must not reset it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [child, fields, fixed, table, today]);

  return (
    <AutoForm
      captcha={isGuest ? config.data?.captcha : undefined}
      fields={formFields}
      formSchema={formSchema}
      onSubmit={async (values, form, { captchaToken }) => {
        try {
          const sent = values as Record<string, unknown>;
          await onSubmit(
            changedValues(
              table.columns,
              Object.fromEntries(fields.map(key => [key, sent[key]])),
              row,
            ),
            captchaToken,
          );
        } catch (error) {
          if (!(error instanceof FeatureRequestError)) throw error;
          const message = error.message || t("error.desc");
          if (error.field !== undefined && fields.includes(error.field)) {
            setFormFieldError(form, error.field, message);
          } else {
            toast.error(t("error.title"), { description: message });
          }
        }
      }}
      submitButtonProps={{
        children: submitLabel,
        disabled: isGuest && config.isPending,
      }}
    >
      {preview ? (
        <Summary fields={fields} preview={preview}>
          {summary}
        </Summary>
      ) : (
        summary
      )}
    </AutoForm>
  );
};
