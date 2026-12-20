import type { PersonalInformationFields } from "@vitnode/api/lib/user-personal-information";

import { ArrowsClockwiseIcon, PhoneIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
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
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormCombobox } from "@/components/form/fields/combobox";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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

import type { UpdatePersonalInformation } from "./personal-update";
import type { ProfileSummaryUser } from "./profile-summary";
import type { UpdateTimeZone } from "./time-zone-update";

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

  if (!device || device === value) return null;

  return (
    <Button
      className="h-auto self-start px-0 text-start whitespace-normal"
      onClick={() => {
        form.setFieldValue("timeZone", device);
      }}
      type="button"
      variant="link"
    >
      {t("timeZoneUseDevice", { timeZone: timeZoneLabel(device) })}
    </Button>
  );
};

export interface ProfileSheetFormProps {
  canEdit: boolean;
  fields: PersonalInformationFields;
  onDone: () => void;
  onTimeZoneUpdate: UpdateTimeZone;
  onUpdate: UpdatePersonalInformation;
  user: ProfileSummaryUser;
}

/**
 * The Edit profile sheet's form: built-in personal fields, the custom profile
 * fields the member's roles give them and the time zone, saved with one
 * Save. Built-in and custom answers go through one request and one
 * transaction; the time zone saves only once that succeeded.
 */
export const ProfileSheetForm = (props: ProfileSheetFormProps) => {
  const queryClient = useQueryClient();
  const { data: custom } = useSuspenseQuery(myProfileFieldsQueryOptions());
  // Valid unsaved input carried across a refresh of the field definitions.
  const [draft, setDraft] = React.useState<Record<string, unknown>>({});

  return (
    <ProfileSheetFormInner
      {...props}
      custom={custom}
      draft={draft}
      key={custom.revision}
      onStale={async values => {
        setDraft(values);
        await queryClient.invalidateQueries({
          queryKey: myProfileFieldsQueryOptions().queryKey,
        });
      }}
    />
  );
};

const ProfileSheetCustomSection = ({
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
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-5 border-t pt-6 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-balance" id={headingId}>
          {tFields("section_title")}
        </h3>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {tFields("section_desc")}
        </p>
      </div>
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
      <ProfileFieldGroups fields={orderedFields}>
        {items => (
          <div className="flex flex-col gap-5">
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
                  <ReadonlyProfileField field={field} />
                  {rendered[profileFieldConfirmKey(field.id)]}
                </React.Fragment>
              ),
            )}
          </div>
        )}
      </ProfileFieldGroups>
    </section>
  );
};

const ProfileSheetRegionSection = ({
  device,
  headingId,
  timeZoneField,
}: {
  device: null | string;
  headingId: string;
  timeZoneField: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.settings.overview");

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-5 border-t pt-6 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-balance" id={headingId}>
          {t("regionTitle")}
        </h3>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("regionDesc")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {timeZoneField}
        <UseDeviceTimeZone device={device} />
      </div>
    </section>
  );
};

const ProfileSheetFormInner = ({
  canEdit,
  custom,
  draft,
  fields,
  onDone,
  onStale,
  onTimeZoneUpdate,
  onUpdate,
  user,
}: ProfileSheetFormProps & {
  custom: MyProfileFields;
  draft: Record<string, unknown>;
  onStale: (values: Record<string, unknown>) => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const tFields = useTranslations("core.profile_fields");
  const tError = useTranslations("core.global.errors");
  const headingId = React.useId();
  const zones = React.useMemo(() => supportedTimeZones(), []);
  const zoneLabels = React.useMemo(
    () => zones.map(zone => ({ label: timeZoneLabel(zone), value: zone })),
    [zones],
  );
  const [device] = React.useState(deviceTimeZone);
  const initialTimeZone = user.timeZone ?? device ?? "UTC";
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
  const missingCount = customFields.filter(field => field.missing).length;
  const maxLengthOf = (fieldId: number) => {
    const field = customFields.find(item => item.id === fieldId);

    return field ? profileFieldMaxLength(field) : 0;
  };
  const kept = <T,>(key: string, fallback: T): T =>
    key in draft ? (draft[key] as T) : fallback;

  const formSchema = z.object({
    firstName: z
      .string()
      .max(USER_FIRST_NAME_MAX_LENGTH)
      .default(kept("firstName", user.firstName ?? "")),
    lastName: z
      .string()
      .max(USER_LAST_NAME_MAX_LENGTH)
      .default(kept("lastName", user.lastName ?? "")),
    phone: z
      .string()
      .max(USER_PHONE_MAX_LENGTH)
      .refine(
        value => value.trim() === "" || USER_PHONE_PATTERN.test(value.trim()),
        { message: tError("field_invalid_phone") },
      )
      .default(kept("phone", user.phone ?? "")),
    headline: z
      .string()
      .max(USER_HEADLINE_MAX_LENGTH)
      .default(kept("headline", user.headline ?? "")),
    showRealName: z.boolean().default(kept("showRealName", user.showRealName)),
    timeZone: z
      .enum(zones as [string, ...string[]])
      .default(kept("timeZone", initialTimeZone)),
    ...profileFieldFormShape({
      draft,
      enforceRequired: true,
      fields: customFields,
      message: (code, max) => tFields(`errors.${code}`, { max }),
    }),
    ...profileFieldConfirmShape(customFields),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const changes = profileChanges({
      canEdit,
      fields,
      initialTimeZone,
      user,
      values,
    });
    const formValues = values as Record<string, unknown>;
    const customValues = profileFieldChanges(customFields, formValues);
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
        : await onTimeZoneUpdate(changes.timeZone);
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
      className="flex min-h-0 flex-1 flex-col gap-0"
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
                    description={t("showRealNameDesc")}
                    label={t("showRealName")}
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
          <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto overscroll-contain px-4 py-5">
            {personalFields.length > 0 || hasRealName ? (
              <section
                aria-labelledby={`${headingId}-personal`}
                className="flex flex-col gap-5"
              >
                <h3
                  className="text-base font-semibold text-balance"
                  id={`${headingId}-personal`}
                >
                  {t("personalTitle")}
                </h3>
                {personalFields.map(field => (
                  <React.Fragment key={field}>{rendered[field]}</React.Fragment>
                ))}
                {rendered.showRealName}
              </section>
            ) : null}
            {orderedFields.length > 0 ? (
              <ProfileSheetCustomSection
                hasDraft={Object.keys(draft).length > 0}
                headingId={`${headingId}-custom`}
                missingCount={missingCount}
                orderedFields={orderedFields}
                rendered={rendered}
              />
            ) : null}
            <ProfileSheetRegionSection
              device={device}
              headingId={`${headingId}-region`}
              timeZoneField={rendered.timeZone}
            />
          </div>
          <AutoFormSheetFooter submitLabel={t("save")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};
