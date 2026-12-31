import type { PersonalInformationFields } from "@vitnode/api/lib/user-personal-information";

import {
  ArrowsClockwiseIcon,
  FloppyDiskIcon,
  GlobeIcon,
  PhoneIcon,
  UserIcon,
  ListBulletsIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { profileFieldMaxLength } from "@vitnode/api/lib/profile-fields/values";
import {
  PERSONAL_INFORMATION_TEXT_FIELDS,
  USER_FIRST_NAME_MAX_LENGTH,
  USER_HEADLINE_MAX_LENGTH,
  USER_LAST_NAME_MAX_LENGTH,
  USER_PHONE_MAX_LENGTH,
  USER_PHONE_PATTERN,
} from "@vitnode/api/lib/user-personal-information";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { MyProfileFields } from "@/views/profile-fields/profile-fields-query";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormStickyFooter } from "@/components/form/auto-form-sticky-footer";
import { AutoFormCombobox } from "@/components/form/fields/combobox";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { setFormFieldError, useFormApi } from "@/components/ui/form";
import { InputGroupAddon } from "@/components/ui/input-group";
import {
  confirmedProfileFieldIds,
  profileFieldChanges,
  profileFieldConfirmItems,
  profileFieldConfirmKey,
  profileFieldConfirmShape,
  profileFieldFormItems,
  profileFieldFormKey,
  profileFieldFormShape,
  ReadonlyProfileField,
} from "@/views/profile-fields/profile-field-controls";
import { ProfileFieldGroups } from "@/views/profile-fields/profile-field-groups";
import { myProfileFieldsQueryOptions } from "@/views/profile-fields/profile-fields-query";

import type { SettingsOverviewUser } from "./overview";
import type { UpdatePersonalInformation } from "./personal-update";
import type { UpdateTimeZone } from "./time-zone-update";

import { SettingsGroup } from "../settings-group";
import { OverviewFact } from "./overview-fact";
import { profileChanges } from "./profile-changes";
import {
  deviceTimeZone,
  supportedTimeZones,
  timeZoneLabel,
} from "./time-zone-update";

const TEXT_INPUTS = {
  firstName: { autoComplete: "given-name" },
  headline: { autoComplete: "off" },
  lastName: { autoComplete: "family-name" },
  phone: {
    autoComplete: "tel",
    inputMode: "tel",
    placeholder: "+48 600 700 800",
    type: "tel",
  },
} as const;

const UseDeviceTimeZone = ({ device }: { device: null | string }) => {
  const t = useTranslations("core.auth.settings.overview");
  const { form } = useFormApi();
  const value = useSelector(form.store, state => state.values.timeZone);

  if (!device) return null;

  return (
    <Button
      className="h-auto self-start px-0 text-start whitespace-normal"
      disabled={device === value}
      onClick={() => {
        form.setFieldValue("timeZone", device);
      }}
      type="button"
      variant="link"
    >
      <GlobeIcon aria-hidden weight="duotone" />
      {t("timeZoneUseDevice", { timeZone: timeZoneLabel(device) })}
    </Button>
  );
};

interface ProfileFormProps {
  avatar: React.ReactNode;
  canEdit: boolean;
  fields: PersonalInformationFields;
  onTimeZoneUpdate: UpdateTimeZone;
  onUpdate: UpdatePersonalInformation;
  user: SettingsOverviewUser;
}

/**
 * Inline editor for built-in personal fields, the custom profile
 * fields the member's roles give them and the time zone, saved with one
 * action. Built-in and custom answers go through one request and one
 * transaction; the time zone saves only once that succeeded.
 */
export const ProfileForm = (props: ProfileFormProps) => {
  const queryClient = useQueryClient();
  const { data: custom } = useSuspenseQuery(
    myProfileFieldsQueryOptions(props.user.id),
  );
  // Valid unsaved input carried across a refresh of the field definitions.
  const [draft, setDraft] = React.useState<Record<string, unknown>>({});
  const [saved, markSaved] = React.useReducer(n => n + 1, 0);

  return (
    <ProfileFormInner
      {...props}
      custom={custom}
      draft={draft}
      key={`${custom.revision}:${saved}`}
      onDone={() => {
        setDraft({});
        markSaved();
      }}
      onStale={async values => {
        setDraft(values);
        await queryClient.invalidateQueries({
          queryKey: myProfileFieldsQueryOptions(props.user.id).queryKey,
        });
      }}
    />
  );
};

const ProfileCustomSection = ({
  hasDraft,
  headingId,
  missingCount,
  orderedFields,
  rendered,
}: {
  hasDraft: boolean;
  headingId: string;
  missingCount: number;
  orderedFields: (
    | MyProfileFields["builtIn"][number]
    | MyProfileFields["fields"][number]
  )[];
  rendered: Record<string, React.ReactNode>;
}) => {
  const tFields = useTranslations("core.profile_fields");

  return (
    <Card render={<section aria-labelledby={headingId} />}>
      <CardHeader>
        <CardIcon>
          <ListBulletsIcon aria-hidden />
        </CardIcon>
        <CardTitle render={<h3 />} id={headingId}>
          {tFields("section_title")}
        </CardTitle>
        <CardDescription>{tFields("section_desc")}</CardDescription>
      </CardHeader>
      <div className="flex min-w-0 flex-col gap-(--card-gap) [&_h4]:px-(--card-gap) [&>section]:gap-2">
        <div className="flex flex-col gap-2 px-(--card-gap) empty:hidden">
          {missingCount > 0 ? (
            <Alert variant="warning">
              <AlertTitle>
                {tFields("missing_title", { count: missingCount })}
              </AlertTitle>
              <AlertDescription>{tFields("missing_desc")}</AlertDescription>
            </Alert>
          ) : null}
          {hasDraft ? (
            <Alert
              icon={<ArrowsClockwiseIcon aria-hidden weight="duotone" />}
              variant="info"
            >
              <AlertDescription>{tFields("stale.kept")}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <ProfileFieldGroups fields={orderedFields}>
          {items => (
            <CardPanel className="px-4 sm:px-5">
              {items.map(field =>
                !("access" in field) ? (
                  <React.Fragment key={field.id}>
                    {rendered[field.key]}
                  </React.Fragment>
                ) : field.access === "editable" ? (
                  <React.Fragment key={field.id}>
                    {rendered[profileFieldFormKey(field.id)]}
                    {rendered[profileFieldConfirmKey(field.id)]}
                  </React.Fragment>
                ) : (
                  <React.Fragment key={field.id}>
                    <div className="py-3">
                      <ReadonlyProfileField field={field} />
                    </div>
                    {rendered[profileFieldConfirmKey(field.id)]}
                  </React.Fragment>
                ),
              )}
            </CardPanel>
          )}
        </ProfileFieldGroups>
      </div>
    </Card>
  );
};

// Restoring a draft as edits keeps Discard tied to the last saved values.
const ProfileActions = ({
  canAnswerNo,
  draft,
}: {
  /** An unanswered switch is off already, so "No" is saved without an edit. */
  canAnswerNo: boolean;
  draft: Record<string, unknown>;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const { form } = useFormApi();
  const edited = useSelector(form.store, state => !state.isDefaultValue);
  const dirty = edited || canAnswerNo;
  const restored = React.useRef(false);
  React.useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    for (const [name, value] of Object.entries(draft)) {
      // A changed audience always needs fresh consent.
      if (name in form.state.values && !name.startsWith("pfc_"))
        form.setFieldValue(name, value);
    }
  }, [draft, form]);

  return (
    <div
      className="ease-fluid sticky bottom-[calc(var(--mobile-nav-offset,0px)+1rem)] z-10 grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-150 data-dirty:grid-rows-[1fr] data-dirty:pt-3 data-dirty:opacity-100 data-dirty:duration-200 motion-reduce:transition-opacity"
      data-dirty={dirty || undefined}
      inert={!dirty}
    >
      <div className="min-h-0 overflow-hidden rounded-xl">
        <AutoFormStickyFooter
          canSubmitUnchanged={canAnswerNo}
          className="bg-popover text-popover-foreground border-border supports-[backdrop-filter]:bg-popover static justify-end gap-2 rounded-xl border p-2 shadow-sm sm:justify-between sm:px-3 [&>div:first-child]:max-sm:sr-only"
        >
          <FloppyDiskIcon aria-hidden weight="duotone" />
          {t("save")}
        </AutoFormStickyFooter>
      </div>
    </div>
  );
};

const ProfileFields = ({ children }: { children: React.ReactNode }) => {
  const { form } = useFormApi();
  const submitting = useSelector(form.store, state => state.isSubmitting);
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-4 disabled:pointer-events-none"
      disabled={submitting}
    >
      {children}
    </fieldset>
  );
};

/** The zones to pick from, with the member's own even if this browser lacks it. */
const useTimeZoneChoices = (current: SettingsOverviewUser["timeZone"]) => {
  const t = useTranslations("core.auth.settings.overview");
  const zones = React.useMemo(() => {
    const options = supportedTimeZones();
    if (current && !options.includes(current)) options.push(current);
    return ["auto", ...options];
  }, [current]);
  const zoneLabels = React.useMemo(
    () =>
      zones.map(zone => ({
        label: zone === "auto" ? t("timeZoneAuto") : timeZoneLabel(zone),
        value: zone,
      })),
    [zones, t],
  );
  const hydrated = useHydrated();
  const device = React.useMemo(
    () => (hydrated ? deviceTimeZone() : null),
    [hydrated],
  );

  return { device, zoneLabels, zones };
};

const useProfileFormSchema = ({
  customFields,
  initialTimeZone,
  user,
  zones,
}: {
  customFields: MyProfileFields["fields"];
  initialTimeZone: string;
  user: SettingsOverviewUser;
  zones: string[];
}) => {
  const tFields = useTranslations("core.profile_fields");
  const tError = useTranslations("core.global.errors");

  return z.object({
    firstName: z
      .string()
      .max(USER_FIRST_NAME_MAX_LENGTH)
      .default(user.firstName ?? ""),
    lastName: z
      .string()
      .max(USER_LAST_NAME_MAX_LENGTH)
      .default(user.lastName ?? ""),
    phone: z
      .string()
      .max(USER_PHONE_MAX_LENGTH)
      .refine(
        value => value.trim() === "" || USER_PHONE_PATTERN.test(value.trim()),
        { message: tError("field_invalid_phone") },
      )
      .default(user.phone ?? ""),
    headline: z
      .string()
      .max(USER_HEADLINE_MAX_LENGTH)
      .default(user.headline ?? ""),
    showRealName: z.boolean().default(user.showRealName),
    timeZone: z.enum(zones as [string, ...string[]]).default(initialTimeZone),
    ...profileFieldFormShape({
      enforceRequired: true,
      fields: customFields,
      message: (code, max) => tFields(`errors.${code}`, { max }),
    }),
    ...profileFieldConfirmShape(customFields),
  });
};

/** The built-in details, for a member who may not change them. */
const ReadonlyPersonalFacts = ({
  fields,
  user,
}: Pick<ProfileFormProps, "fields" | "user">) => {
  const t = useTranslations("core.auth.settings.overview");

  return (
    <ul className="divide-y">
      {PERSONAL_INFORMATION_TEXT_FIELDS.filter(field => fields[field]).map(
        field => (
          <OverviewFact key={field} label={t(field)} value={user[field]} />
        ),
      )}
      {fields.showRealName && (
        <OverviewFact
          label={t("realName")}
          value={user.showRealName ? t("realNameShown") : t("realNameHidden")}
        />
      )}
    </ul>
  );
};

const ProfileFormInner = ({
  avatar,
  canEdit,
  custom,
  draft,
  fields,
  onDone,
  onStale,
  onTimeZoneUpdate,
  onUpdate,
  user,
}: ProfileFormProps & {
  custom: MyProfileFields;
  draft: Record<string, unknown>;
  onDone: () => void;
  onStale: (values: Record<string, unknown>) => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const tFields = useTranslations("core.profile_fields");
  const tError = useTranslations("core.global.errors");
  const headingId = React.useId();
  const { device, zoneLabels, zones } = useTimeZoneChoices(user.timeZone);
  const initialTimeZone = user.timeZone ?? "auto";
  const textFields = canEdit
    ? PERSONAL_INFORMATION_TEXT_FIELDS.filter(field => fields[field])
    : [];
  const hasRealName = canEdit && fields.showRealName;
  const textFieldSet = new Set(textFields);
  const customFields = custom.fields;
  const names = custom.builtIn.filter(field => textFieldSet.has(field.key));
  const nameKeySet = new Set<string>(names.map(field => field.key));
  const personalFields = textFields.filter(key => !nameKeySet.has(key));
  // Name controls share the visual order, but never enter the custom answer payload.
  const orderedFields = [...customFields, ...names].sort(
    (a, b) => a.position - b.position || a.id - b.id,
  );
  const editableCustom = customFields.filter(
    field => field.access === "editable",
  );
  const canAnswerNo = editableCustom.some(
    field => field.missing && field.type === "checkbox",
  );
  const missingCount = customFields.filter(field => field.missing).length;
  const maxLengthOf = (fieldId: number) => {
    const field = customFields.find(item => item.id === fieldId);

    return field ? profileFieldMaxLength(field) : 0;
  };
  const formSchema = useProfileFormSchema({
    customFields,
    initialTimeZone,
    user,
    zones,
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    if (form.state.isDefaultValue && !canAnswerNo) return;
    const changes = profileChanges({
      canEdit,
      fields,
      initialTimeZone,
      user,
      values,
    });
    const formValues = values as Record<string, unknown>;
    const customValues = profileFieldChanges(customFields, formValues, {
      enforceRequired: true,
    });
    const confirmAudience = confirmedProfileFieldIds(customFields, formValues);
    // The custom section is saved as a whole whenever it has anything the
    // member may change, so required answers are checked on every save.
    const sendCustom = editableCustom.length > 0 || confirmAudience.length > 0;
    const input = {
      ...changes.personal,
      ...(sendCustom
        ? {
            profileFields: {
              confirmAudience,
              revision: custom.revision,
              values: customValues,
            },
          }
        : {}),
    };

    const personal =
      Object.keys(input).length > 0 ? await onUpdate(input) : null;
    if (personal?.error?.status === 409) {
      toast.warning(tFields("stale.title"), {
        description: tFields("stale.desc"),
      });
      await onStale(formValues);

      return;
    }
    const filtered =
      personal?.error?.status === 422 ? personal.error : undefined;
    if (filtered?.field) {
      setFormFieldError(
        form,
        filtered.field,
        t("filtered", { words: filtered.words?.join(", ") ?? "" }),
      );

      return;
    }
    if (filtered?.profileFields) {
      for (const error of filtered.profileFields) {
        setFormFieldError(
          form,
          profileFieldFormKey(error.fieldId),
          error.code === "filtered"
            ? t("filtered", { words: error.words?.join(", ") ?? "" })
            : tFields(`errors.${error.code}`, {
                max: maxLengthOf(error.fieldId),
              }),
        );
      }

      return;
    }
    if (personal?.error) {
      toast.error(tError("title"), {
        description: tError("internal_server_error"),
      });

      return;
    }

    const zone =
      changes.timeZone === undefined
        ? null
        : await onTimeZoneUpdate(
            changes.timeZone === "auto" ? null : changes.timeZone,
          );
    if (zone?.error) {
      toast.error(tError("title"), {
        description: tError("internal_server_error"),
      });

      return;
    }

    toast.success(t("saved"), { description: t("savedDesc") });
    onDone();
  };

  return (
    <AutoForm
      className="min-w-0 gap-0 [&_[data-layout=split]]:scroll-mt-36 [&_[data-layout=split]]:scroll-mb-44 [&_[data-layout=split]]:border-t-0 [&_[data-layout=split]]:py-3 @2xl/auto-form:[&_[data-layout=split]]:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]"
      fieldLayout="split"
      fields={[
        ...textFields.map(field => ({
          component: (props: React.ComponentProps<typeof AutoFormInput>) => (
            <AutoFormInput
              {...props}
              {...TEXT_INPUTS[field]}
              description={
                field === "headline"
                  ? t("headlineDesc", { max: USER_HEADLINE_MAX_LENGTH })
                  : undefined
              }
              label={t(field)}
            >
              {field === "phone" ? (
                <InputGroupAddon>
                  <PhoneIcon aria-hidden weight="duotone" />
                </InputGroupAddon>
              ) : null}
            </AutoFormInput>
          ),
          id: field,
        })),
        ...(hasRealName
          ? [
              {
                component: (
                  props: React.ComponentProps<typeof AutoFormSwitch>,
                ) => (
                  <AutoFormSwitch
                    {...props}
                    label={t("showRealName")}
                    tip={t("showRealNameDesc")}
                  />
                ),
                id: "showRealName",
              },
            ]
          : []),
        ...profileFieldFormItems(customFields),
        ...profileFieldConfirmItems(customFields),
        {
          component: props => (
            <AutoFormCombobox
              {...props}
              description={t("timeZoneDesc")}
              label={t("timeZone")}
              labels={zoneLabels}
            />
          ),
          id: "timeZone",
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <>
          <ProfileFields>
            <SettingsGroup
              list={false}
              icon={UserIcon}
              section="personal"
              title={t("personalTitle")}
            >
              <ul>{avatar}</ul>
              {personalFields.map(field => (
                <React.Fragment key={field}>{rendered[field]}</React.Fragment>
              ))}
              {rendered.showRealName}
              {!canEdit && (
                <ReadonlyPersonalFacts fields={fields} user={user} />
              )}
            </SettingsGroup>
            <SettingsGroup
              description={t("regionDesc")}
              list={false}
              icon={GlobeIcon}
              section="region"
              title={t("regionTitle")}
            >
              <div className="flex flex-col items-stretch">
                {rendered.timeZone}
                <div className="flex min-h-9 items-start">
                  <UseDeviceTimeZone
                    device={device && zones.includes(device) ? device : null}
                  />
                </div>
              </div>
            </SettingsGroup>
            {orderedFields.length > 0 ? (
              <ProfileCustomSection
                hasDraft={Object.keys(draft).length > 0}
                headingId={headingId}
                missingCount={missingCount}
                orderedFields={orderedFields}
                rendered={rendered}
              />
            ) : null}
          </ProfileFields>
          <ProfileActions canAnswerNo={canAnswerNo} draft={draft} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};
