import type { AutoFormOnSubmit } from "@vitnode/core/components/form/auto-form";
import type React from "react";

import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { getColorPresetId } from "@vitnode/api/lib/color-presets";
import {
  getLangValue,
  multiLangValueSchema,
} from "@vitnode/api/lib/helpers/multi-lang";
import {
  AutoForm,
  setFormFieldError,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormFieldFrame } from "@vitnode/core/components/form/common/field-frame";
import { AutoFormCascader } from "@vitnode/core/components/form/fields/cascader";
import { AutoFormEmojiIcon } from "@vitnode/core/components/form/fields/emoji-icon";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormRoles } from "@vitnode/core/components/form/fields/input-roles";
import { AutoFormRadioGroup } from "@vitnode/core/components/form/fields/radio-group";
import { ColorPresetPicker } from "@vitnode/core/components/ui/color-preset-picker";
import { getColorPresetValue } from "@vitnode/core/components/ui/color-presets";
import { useFormApi } from "@vitnode/core/components/ui/form";
import { useAdminIdentity } from "@vitnode/core/tanstack/admin";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { adminErrorBodyOf } from "@vitnode/core/views/admin/views/core/shared/admin-mutation";
import { searchAdminRolesInBrowser } from "@vitnode/core/views/admin/views/core/users/roles/roles-query";
import { getVitNodeConfig } from "@vitnode/core/vitnode.config";
import { cn } from "cn";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import { PREFIX_NAME_MAX, prefixName } from "@/content/prefix";

import type { AdminPrefix, PrefixForum } from "./prefixes-api";

import { forumOptions } from "../forum-options";
import { PrefixBadge } from "../topic-prefix";
import {
  createPrefix,
  prefixForumsQueryOptions,
  updatePrefix,
} from "./prefixes-api";

/** The light theme's own values: `.dark` can be nested, light cannot. */
const LIGHT = {
  "--card": "oklch(1 0 0)",
  "--foreground": "oklch(0.235 0 0)",
  "--muted": "oklch(0.96 0 0)",
  "--muted-foreground": "oklch(0.45 0 0)",
  "--status-tint": "10%",
  colorScheme: "light",
} as React.CSSProperties;

/** The badge before a topic title, as it is typed, in both themes. */
const Preview = () => {
  const t = useTranslations("@vitnode/forum.admin.prefixes.form");
  const locale = useLocale();
  const { form } = useFormApi();
  const { color, icon, name } = useSelector(
    form.store,
    state =>
      state.values as {
        color: string;
        icon: string;
        name: { languageCode: string; value: string }[];
      },
  );
  const shown = name.filter(item => item.value.trim() !== "");
  const prefix = {
    color: getColorPresetId(color),
    icon: icon || null,
    name:
      prefixName({ name: shown }, locale) === ""
        ? [{ languageCode: locale, value: t("preview_name") }]
        : shown,
  };

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{t("preview")}</figcaption>
      <div className="grid overflow-hidden rounded-xl border">
        {(["light", "dark"] as const).map(theme => (
          <div
            className={cn(
              "bg-card text-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 p-3 text-sm font-semibold",
              theme,
            )}
            key={theme}
            style={theme === "light" ? LIGHT : undefined}
          >
            <PrefixBadge prefix={prefix} />
            <span className="min-w-0 wrap-anywhere">{t("preview_title")}</span>
          </div>
        ))}
      </div>
    </figure>
  );
};

/** The role list under "Who can choose it", while only some roles can. */
const RolesReveal = ({ children }: { children: React.ReactNode }) => {
  const { form } = useFormApi();
  const open = useSelector(
    form.store,
    state => (state.values as { access: string }).access === "roles",
  );

  return (
    <div
      className={cn(
        "ease-fluid grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-opacity",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
      inert={!open}
    >
      <div className="-mx-1 min-h-0 overflow-hidden px-1">
        <div className="pt-6">{children}</div>
      </div>
    </div>
  );
};

interface PrefixFormProps {
  onSaved: () => Promise<void>;
  /** The prefix to edit; leave out to create one. */
  prefix?: AdminPrefix;
}

const Form = ({
  forums,
  onSaved,
  prefix,
}: PrefixFormProps & { forums: PrefixForum[] }) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes.form");
  const locale = useLocale();
  const defaultLanguage = getVitNodeConfig().i18n.defaultLocale;
  const own = new Set(prefix?.forums.map(forum => forum.id));
  const options = forumOptions(
    // A forum that only links elsewhere takes no topics.
    forums.map(forum => ({
      ...forum,
      disabled: forum.isLink && !own.has(forum.id),
    })),
  );
  const formSchema = z
    .object({
      name: multiLangValueSchema({ maxLength: PREFIX_NAME_MAX })
        .refine(
          value => getLangValue(value, defaultLanguage).trim() !== "",
          t("name_required"),
        )
        .default(prefix?.name ?? []),
      icon: z.string().default(prefix?.icon ?? ""),
      color: z
        .string()
        .default(prefix?.color ? getColorPresetValue(prefix.color) : ""),
      forums: z.array(z.string()).default([...own].map(String)),
      access: z
        .enum(["everyone", "roles"])
        .default(prefix?.roles ? "roles" : "everyone"),
      roleIds: z
        .array(z.number())
        .default(prefix?.roles?.map(role => role.id) ?? []),
    })
    .refine(
      values => values.access === "everyone" || values.roleIds.length > 0,
      { message: t("roles_required"), path: ["roleIds"] },
    );

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const names = values.name
      .map(item => ({ ...item, value: item.value.trim() }))
      .filter(item => item.value !== "");
    const colorId = getColorPresetId(values.color);
    const body = {
      color: colorId === "default" ? null : colorId,
      forumIds: values.forums.map(Number),
      icon: values.icon || null,
      // Links are made from the first one: the site's default language.
      name: names.sort(
        (a, b) =>
          Number(b.languageCode === defaultLanguage) -
          Number(a.languageCode === defaultLanguage),
      ),
      roleIds: values.access === "roles" ? values.roleIds : null,
    };
    const result = prefix
      ? await updatePrefix(prefix.id, body)
      : await createPrefix(body);
    const name = prefixName({ name: body.name }, locale);

    if ("error" in result) {
      if (result.error.cancelled) return;
      const code = adminErrorBodyOf<{ code: string }>(
        result.error.message,
      )?.code;
      if (code === "duplicate") {
        setFormFieldError(form, "name", t("duplicate"));
      } else if (code === "forum_full") {
        setFormFieldError(form, "forums", t("forum_full"));
      } else {
        toast.error(t("error"), { description: t("error_desc") });
      }

      return;
    }
    toast.success(t(prefix ? "saved" : "created"), {
      description: t(prefix ? "saved_desc" : "created_desc", { name }),
    });
    await onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "name",
          component: props => (
            <AutoFormInput
              {...props}
              autoComplete="off"
              label={t("name")}
              multiLang
            />
          ),
        },
        {
          id: "icon",
          component: props => (
            <AutoFormEmojiIcon
              {...props}
              label={t("icon")}
              otherProps={{ ...props.otherProps, isOptional: true }}
            />
          ),
        },
        {
          id: "color",
          component: ({ field }) => (
            <AutoFormFieldFrame label={t("color")}>
              {/* A field stretches what is directly in it, swatches too. */}
              <div>
                <ColorPresetPicker
                  onChange={field.onChange}
                  value={typeof field.value === "string" ? field.value : ""}
                />
              </div>
            </AutoFormFieldFrame>
          ),
        },
        {
          id: "forums",
          component: props => (
            <AutoFormCascader
              {...props}
              label={t("forums")}
              multiple
              options={options}
              placeholder={t("forums_placeholder")}
              searchable
              selectableBranches
              showClear
              tip={t("forums_tip")}
            />
          ),
        },
        {
          id: "access",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("access")}
              labels={[
                { label: t("access_everyone"), value: "everyone" },
                { label: t("access_roles"), value: "roles" },
              ]}
              tip={t("access_tip")}
            />
          ),
        },
        {
          id: "roleIds",
          component: props => (
            <AutoFormRoles
              {...props}
              label={t("roles")}
              multiple
              placeholder={t("roles_placeholder")}
              search={searchAdminRolesInBrowser}
              selected={prefix?.roles ?? []}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={prefix ? `prefix-${prefix.id}` : "prefix-new"}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-5">
            <Preview />
            {rendered.name}
            {rendered.icon}
            {rendered.color}
            {rendered.forums}
            <div className="flex flex-col">
              {rendered.access}
              <RolesReveal>{rendered.roleIds}</RolesReveal>
            </div>
          </div>
          <AutoFormSheetFooter
            submitLabel={t(prefix ? "submit_save" : "submit_create")}
          />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

/** Creates or edits a prefix: a sheet body. */
const PrefixForm = (props: PrefixFormProps) => {
  const forums = useQuery(prefixForumsQueryOptions(useAdminIdentity()));
  if (forums.isPending) {
    return <FormFieldsPendingSkeleton footer="sheet" rows={5} />;
  }

  return <Form {...props} forums={forums.data ?? []} />;
};

export default PrefixForm;
