import type { FeatureTableView } from "@vitnode/api/features/client";

import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  CheckIcon,
  ImageIcon,
  LightningIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  PlusIcon,
  StarIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { Link, useRouterState } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  useDialog,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LOGIN_PATH, returnToFor } from "@/tanstack/auth/redirects";

import type { AnyRow, FeatureRelation, FeatureTable } from "./types";

import { StaffContext, useRows, useTableView, useViewer } from "./context";
import { FeatureRequestError, useFeatureRequest } from "./data";
import { FeatureForm } from "./form";
import { Stars, StarsInput } from "./stars";
import {
  choiceLabel,
  fieldOf,
  isPrivateTable,
  isSettled,
  mayChange,
  oneOf,
  ratingColumnOf,
} from "./values";

/** A check for what moves a row on, a cross for what calls it off. */
const ActionIcon = ({
  action,
  view: { columns },
}: {
  action: string;
  view: FeatureTableView;
}) => {
  const status = Object.values(columns).find(({ steps }) => steps);
  const decides = status?.decision !== undefined;
  if (action === "cancel" || (decides && action === "reject")) {
    return <XIcon aria-hidden />;
  }
  if (decides && action === "reopen") {
    return <ArrowCounterClockwiseIcon aria-hidden />;
  }

  return status && (!decides || action === "approve") ? (
    <CheckIcon aria-hidden />
  ) : (
    <LightningIcon aria-hidden />
  );
};

/** Runs a change and says what went wrong, in the API's own words. */
const useChange = (feature: string) => {
  const t = useTranslations("core.features");
  const request = useFeatureRequest(feature);
  const [isPending, start] = React.useTransition();
  const run = async (...args: Parameters<typeof request>) => {
    try {
      await request(...args);

      return true;
    } catch (error) {
      toast.error(t("error.title"), {
        description:
          (error instanceof FeatureRequestError && error.message) ||
          t("error.desc"),
      });

      return false;
    }
  };

  return {
    isPending,
    run,
    start: (...args: Parameters<typeof request>) => {
      start(async () => {
        await run(...args);
      });
    },
  };
};

const isRelation = (
  table: FeatureRelation | FeatureTable,
): table is FeatureRelation => "parent" in table;

/** A guest's button: the same words, leading to sign-in and back. */
export const SignInLink = ({
  children,
  size,
  variant,
}: {
  children: React.ReactNode;
  size?: "sm";
  variant?: "outline";
}) => {
  const returnTo = useRouterState({
    select: state => returnToFor(state.location),
  });

  return (
    <Link
      className={buttonVariants({ size, variant })}
      search={{ returnTo }}
      to={LOGIN_PATH}
    >
      {children}
    </Link>
  );
};

/** Closes the dialog the form is in once it is saved. */
const DialogForm = ({
  onSubmit,
  ...props
}: React.ComponentProps<typeof FeatureForm>) => {
  const { setIsDirty, setOpen } = useDialog();

  return (
    <FeatureForm
      {...props}
      onSubmit={async (...args) => {
        await onSubmit(...args);
        setIsDirty?.(false);
        setOpen?.(false);
      }}
    />
  );
};

interface CreateProps {
  in: FeatureRelation | FeatureTable;
  /** Defaults to the table's `labels.create`. */
  label?: string;
  size?: "sm";
  variant?: "outline";
}

/** For a table that only some may add to, which the server knows. */
const CreateForSome = (props: CreateProps) =>
  useRows(props.in).creates ? <CreateButton {...props} /> : null;

/** Whether only staff, or the people a rule names, add rows. */
const isForSome = ({ create }: FeatureTableView): boolean =>
  create === "staff" || create === "people";

/**
 * The button that adds a row, with the form for it. Hidden from members who
 * may not add one; guests are sent to sign in, unless the table takes rows
 * from them too. Pass a row's own relation, like `product.orders`, to add to
 * that row.
 */
export const Create = (props: CreateProps) => {
  const isSome = isForSome(useTableView(props.in));

  return isSome && !isRelation(props.in) ? (
    <CreateForSome {...props} />
  ) : (
    <CreateButton {...props} />
  );
};

const renderAdd = (feature: string) => (name: string) => (
  <OwnCreate feature={feature} name={name} />
);

/** Adds what a form has none of yet, without leaving it. */
const OwnCreate = ({ feature, name }: { feature: string; name: string }) => {
  const table = { feature, name };

  return isForSome(useTableView(table)) ? null : (
    <CreateButton in={table} size="sm" variant="outline" />
  );
};

/** What the viewer is asked for to add a row, and the request that adds it. */
const useCreate = (table: FeatureRelation | FeatureTable) => {
  const t = useTranslations("core.features");
  const viewer = useViewer();
  const view = useTableView(table);
  const request = useFeatureRequest(table.feature);
  const isGuest = viewer === null;
  const parentKey = isRelation(table) ? table.parent.key : null;
  const parentId = isRelation(table) ? table.parent.id : null;
  const preset = React.useMemo(
    () => (parentKey === null ? {} : { [parentKey]: parentId }),
    [parentId, parentKey],
  );
  const { asked, fields } = React.useMemo(() => {
    const keys = view.createFields.filter(key => key !== parentKey);

    return {
      asked: keys,
      // Uploads belong to an account.
      fields: isGuest
        ? keys.filter(key => view.columns[key].kind !== "image")
        : keys,
    };
  }, [isGuest, parentKey, view]);
  const needsAccount =
    isGuest &&
    (!view.guests ||
      asked.some(
        key => !fields.includes(key) && view.columns[key].optional !== true,
      ));

  return {
    fields,
    leavesOutPicture: fields.length < asked.length,
    needsAccount,
    path: `/${table.name}`,
    preset,
    preview:
      view.hasPreview && !needsAccount
        ? { fixed: preset, table: { feature: table.feature, name: table.name } }
        : undefined,
    submit: async (values: Record<string, unknown>, captchaToken: string) => {
      await request(
        "post",
        `/${table.name}`,
        { ...values, ...preset },
        captchaToken,
      );
      // Only staff see it from here on, so there is no row to point at.
      toast.success(
        isPrivateTable(view) && (isGuest || view.read === "staff")
          ? t("sent")
          : t("added"),
      );
    },
    view,
    viewer,
  };
};

const PictureNeedsAccount = () => (
  <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
    <ImageIcon aria-hidden className="size-4 shrink-0" weight="duotone" />
    {useTranslations("core.features.picture")("sign_in")}
  </p>
);

const CreateButton = ({ in: table, label, size, variant }: CreateProps) => {
  const t = useTranslations("core.features");
  const {
    fields,
    leavesOutPicture,
    needsAccount,
    path,
    preset,
    preview,
    submit,
    view,
    viewer,
  } = useCreate(table);
  const change = useChange(table.feature);
  const own =
    label ?? view.labels.create ?? t("add_one", { name: oneOf(table.name) });
  const text =
    isRelation(table) && table.asks
      ? t("ask_to", { name: own.toLowerCase() })
      : own;
  const content = (
    <>
      <PlusIcon aria-hidden />
      {text}
    </>
  );

  // The row's own values say so already: it is sold, or the contest is over.
  if (isRelation(table) && table.closed) return null;
  // The same for everybody, so a guest is not sent to sign in for it.
  if (isRelation(table) && !table.can && table.why !== null) {
    return <span className="text-muted-foreground text-sm">{table.why}</span>;
  }
  if (needsAccount) {
    return isForSome(view) ? null : (
      <SignInLink size={size} variant={variant}>
        {content}
      </SignInLink>
    );
  }
  if (isRelation(table) && !table.can && viewer) return null;

  // A guest's click goes through the form too, which has the captcha.
  if (fields.length === 0 && viewer) {
    return (
      <Button
        isLoading={change.isPending}
        onClick={() => change.start("post", path, preset)}
        size={size}
        variant={variant}
      >
        {content}
      </Button>
    );
  }

  return (
    <Dialog>
      <DialogTrigger
        render={
          // `vitnode check` opens the first one for its picture.
          <Button
            data-feature-create={table.name}
            size={size}
            variant={variant}
          >
            {content}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{text}</DialogTitle>
          {isRelation(table) && (
            <DialogDescription>{table.parent.title}</DialogDescription>
          )}
        </DialogHeader>
        {leavesOutPicture && <PictureNeedsAccount />}
        <DialogForm
          fields={fields}
          fixed={preset}
          onSubmit={submit}
          preview={preview}
          renderAdd={renderAdd(table.feature)}
          submitLabel={text}
          table={view}
        />
      </DialogContent>
    </Dialog>
  );
};

/**
 * The form of a table anybody may write to, open on the page: a contact form.
 * It thanks who sent something, as they can't see it in a list.
 */
export const InlineCreate = ({ in: table }: { in: FeatureTable }) => {
  const t = useTranslations("core.features");
  const { fields, leavesOutPicture, preview, submit, view } = useCreate(table);
  const [isSent, setIsSent] = React.useState(false);

  return (
    <Card className="w-full max-w-2xl">
      <CardContent className="p-4 sm:p-6">
        {isSent ? (
          <Empty className="p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CheckCircleIcon aria-hidden weight="duotone" />
              </EmptyMedia>
              <EmptyTitle render={<h2 />}>{t("sent")}</EmptyTitle>
              <EmptyDescription>{t("sent_desc")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setIsSent(false)} variant="outline">
                <ArrowCounterClockwiseIcon aria-hidden />
                {t("send_another")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {leavesOutPicture && <PictureNeedsAccount />}
            <FeatureForm
              fields={fields}
              onSubmit={async (...args) => {
                await submit(...args);
                setIsSent(true);
              }}
              preview={preview}
              renderAdd={renderAdd(table.feature)}
              submitLabel={
                <>
                  <PaperPlaneTiltIcon aria-hidden />
                  {view.labels.create ?? t("send")}
                </>
              }
              table={view}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
};

/** How long after the last star the rating is saved: arrow keys pass others. */
const RATE_DELAY = 400;

/**
 * Stars for the viewer's own rating, for a table that asks for nothing else.
 * Choosing others changes it, where members may.
 */
export const Rate = ({ in: relation }: { in: FeatureRelation }) => {
  const t = useTranslations("core.features");
  const viewer = useViewer();
  const staff = React.use(StaffContext);
  const view = useTableView(relation);
  const { run } = useChange(relation.feature);
  const [chosen, setChosen] = React.useState<null | number>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const key = ratingColumnOf(view) ?? "";
  const label = view.labels.create ?? t("rate");
  const mine = relation.items.find(({ id }) => id === relation.mine);
  const canChange =
    mine?.can.update === true && (mayChange(view, key, staff) ?? true);
  const saved = mine ? Number(fieldOf(mine, key)) : null;

  if (!viewer) {
    return isForSome(view) || relation.closed ? null : (
      <SignInLink size="sm" variant="outline">
        <StarIcon aria-hidden />
        {label}
      </SignInLink>
    );
  }
  if (!canChange && !relation.can) {
    return mine ? <Stars max={view.columns[key].max} value={saved} /> : null;
  }

  return (
    <StarsInput
      label={label}
      max={view.columns[key].max}
      onChange={stars => {
        setChosen(stars);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          void (
            canChange && mine
              ? run("patch", `/${relation.name}/${String(mine.id)}`, {
                  [key]: stars,
                })
              : run("post", `/${relation.name}`, {
                  [key]: stars,
                  [relation.parent.key]: relation.parent.id,
                })
          ).then(() => setChosen(null));
        }, RATE_DELAY);
      }}
      value={chosen ?? saved}
    />
  );
};

/**
 * Takes the viewer's place in a relation, or gives it back: join and leave,
 * vote and take the vote back. Says so when it is full.
 */
export const Toggle = ({
  in: relation,
  join,
  leave,
  variant,
}: {
  in: FeatureRelation;
  /** Defaults to the table's `labels.create`. */
  join?: string;
  /** Defaults to the table's `labels.remove`. */
  leave?: string;
  /** How the button to join looks; the page's main colour unless set. */
  variant?: "outline";
}) => {
  const t = useTranslations("core.features");
  const view = useTableView(relation);
  const viewer = useViewer();
  const { isPending, start } = useChange(relation.feature);

  if (relation.mine !== null) {
    const mine = relation.items.find(({ id }) => id === relation.mine);
    const status =
      mine && !isSettled(view, mine)
        ? Object.keys(view.only)
            .map(key => choiceLabel(String(fieldOf(mine, key))))
            .join(", ")
        : null;
    const state = status !== null && (
      <Badge variant="secondary">{status}</Badge>
    );
    if (mine && !mine.can.remove) return state || null;
    const button = (
      <Button
        isLoading={isPending}
        onClick={() =>
          start("delete", `/${relation.name}/${String(relation.mine)}`)
        }
        size="sm"
        variant="outline"
      >
        <XIcon aria-hidden />
        {state ? t("take_back") : (leave ?? view.labels.remove ?? t("remove"))}
      </Button>
    );

    return state ? (
      <div className="flex flex-wrap items-center gap-2">
        {state}
        {button}
      </div>
    ) : (
      button
    );
  }
  if (relation.full) {
    return (
      <Badge variant="secondary">
        <CheckIcon aria-hidden />
        {t("full")}
      </Badge>
    );
  }

  // One for the whole contest, say, and it went to another entry.
  const isUsedElsewhere =
    viewer !== null &&
    !relation.can &&
    relation.why !== null &&
    typeof view.columns[relation.parent.key].oncePerUser === "string";
  if (isUsedElsewhere) {
    return (
      <Button
        disabled
        size="sm"
        title={relation.why ?? t("done_already")}
        variant={variant}
      >
        <PlusIcon aria-hidden />
        {join ?? view.labels.create ?? t("add")}
        <span className="sr-only">{relation.why ?? t("done_already")}</span>
      </Button>
    );
  }

  return <Create in={relation} label={join} size="sm" variant={variant} />;
};

/** Runs one of a row's actions from `server.ts`; hidden from who may not. */
export const Action = ({
  do: action,
  in: table,
  label,
  row,
}: {
  do: string;
  in: FeatureTable;
  /** Defaults to the action's `label`. */
  label?: string;
  row: AnyRow;
}) => {
  const view = useTableView(table);
  const { isPending, run, start } = useChange(table.feature);
  const t = useTranslations("core.features");
  const closes = useTranslations("core.global.confirm_action")("cancel");
  if (!(action in view.actions)) {
    throw new Error(
      `${table.name} has no action "${action}". It has: ${Object.keys(view.actions).join(", ") || "none"}.`,
    );
  }
  if (!row.can[action]) return null;
  const { confirm, label: ownLabel } = view.actions[action];
  const path = `/${table.name}/${String(row.id)}/${action}`;
  const text = label ?? ownLabel;
  const content = (
    <>
      <ActionIcon action={action} view={view} />
      {text}
    </>
  );
  if (confirm === undefined) {
    return (
      <Button
        isLoading={isPending}
        onClick={() => start("post", path)}
        size="sm"
        variant="outline"
      >
        {content}
      </Button>
    );
  }

  return (
    <ConfirmActionAlertDialog
      description={confirm}
      onSubmit={async ({ onClose }) => {
        if (await run("post", path)) onClose();
      }}
      // Next to the dialog's own "Cancel", which only closes it.
      textSubmit={text === closes ? t("cancel_confirm") : text}
      title={`${text}?`}
    >
      <Button size="sm" variant="outline">
        {content}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** A choice column: a select for who may change it, a badge for everyone else. */
export const Editable = ({
  field,
  in: table,
  row,
}: {
  field: string;
  in: FeatureTable;
  row: AnyRow;
}) => {
  const view = useTableView(table);
  const { isPending, start } = useChange(table.feature);
  const column = view.columns[field];
  const value = fieldOf(row, field);
  const canChange =
    row.can.update &&
    (mayChange(view, field, React.use(StaffContext)) ??
      (!column.steps && !view.createFields.includes(field)));
  if (!canChange) {
    return value === null ? null : (
      <Badge variant="secondary">{choiceLabel(String(value))}</Badge>
    );
  }

  return (
    <Select
      disabled={isPending}
      items={column.options?.map(option => ({
        label: choiceLabel(option),
        value: option,
      }))}
      onValueChange={next => {
        start("patch", `/${table.name}/${String(row.id)}`, { [field]: next });
      }}
      value={value}
    >
      <SelectTrigger aria-label={column.label} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {column.options?.map(option => (
          <SelectItem key={option} value={option}>
            {choiceLabel(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

/** The form that changes a row, in a dialog the row's menu opens. */
export const EditDialog = ({
  fields,
  onOpenChange,
  open,
  row,
  table,
  title,
}: {
  fields: readonly string[];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  row: AnyRow;
  table: FeatureTable;
  title: string;
}) => {
  const t = useTranslations("core.features");
  const view = useTableView(table);
  const request = useFeatureRequest(table.feature);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("edit_named", { title })}</DialogTitle>
        </DialogHeader>
        <DialogForm
          fields={fields}
          onSubmit={async values => {
            if (Object.keys(values).length === 0) return;
            await request("patch", `/${table.name}/${String(row.id)}`, values);
            toast.success(t("saved"));
          }}
          row={row}
          submitLabel={
            <>
              <PencilSimpleIcon aria-hidden />
              {t("save")}
            </>
          }
          table={view}
        />
      </DialogContent>
    </Dialog>
  );
};

/** Asks, then deletes a row. */
export const RemoveDialog = ({
  onOpenChange,
  open,
  row,
  table,
  title,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  row: AnyRow;
  table: FeatureTable;
  title: string;
}) => {
  const t = useTranslations("core.features");
  const { run } = useChange(table.feature);

  return (
    <ConfirmActionAlertDialog
      description={t("delete_desc")}
      onOpenChange={onOpenChange}
      onSubmit={async ({ onClose }) => {
        if (!(await run("delete", `/${table.name}/${String(row.id)}`))) return;
        onClose();
        toast.success(t("deleted", { title }));
      }}
      open={open}
      textSubmit={t("delete")}
      title={t("delete_named", { title })}
    />
  );
};
