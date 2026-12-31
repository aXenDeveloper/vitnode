import type { PageOptions } from "./content-pages";
import type { ContentField } from "./content-resource";

const control = ({ type }: ContentField) => {
  switch (type) {
    case "boolean":
      return ["switch", "AutoFormSwitch"];
    case "int":
    case "number":
      return ["number", "AutoFormNumber"];
    case "richText":
      return ["editor", "AutoFormEditor"];
    case "textarea":
      return ["textarea", "AutoFormTextarea"];
    default:
      return ["input", "AutoFormInput"];
  }
};

const validation = ({ optional, type }: ContentField) => {
  const nullable = optional ? ".nullable()" : "";
  switch (type) {
    case "boolean":
      return "z.boolean()";
    case "int":
      return `z.number().int()${nullable}`;
    case "number":
      return `z.number()${nullable}`;
    case "richText":
      return optional
        ? "zodRichTextDocument"
        : "zodRichTextDocument.refine(doc => !isRichTextEmpty(doc))";
    default:
      return `z.string().trim()${optional ? "" : ".min(1)"}${type === "text" ? ".max(200)" : ""}`;
  }
};

const emptyValue = ({ type, optional }: ContentField) => {
  switch (type) {
    case "boolean":
      return "false";
    case "int":
    case "number":
      return optional ? "null" : "0";
    case "richText":
      return "emptyRichTextDocument()";
    default:
      return '""';
  }
};

const editLoader = ({
  definition,
  definitionPath,
  module,
  namespace,
}: PageOptions) => `import { type ContentIdOf, parseContentIdOf } from "@vitnode/core/content";
import { useState } from "react";

import { ${definition} } from "${definitionPath}";

const read = async (id: ContentIdOf<typeof ${definition}>) =>
  await fetcher({
    plugin: manifest.id, method: "get", module: "${module}", path: "/{id}/edit",
    args: { params: { id } },
  });

const load = async (param: string) => {
  const id = parseContentIdOf(${definition}, param);
  if (id === null) return { state: "missing" as const };
  const response = await read(id);
  if (response.status === 200) return { state: "ready" as const, record: await response.json() };
  if (response.status === 401) return { state: "signed_out" as const };
  if (response.status === 403) return { state: "forbidden" as const };
  if (response.status === 404) return { state: "missing" as const };

  throw new Error("Loading ${module} for editing failed.");
};

type Data = Awaited<ReturnType<typeof load>>;
type RecordData = Extract<Data, { state: "ready" }>["record"];

export const route = definePluginRoute({
  load: async ({ params }) => await load(params.id),
  head: ({ t }) => ({ title: t("${namespace}.pages.edit"), robots: "noindex, nofollow" }),
});
`;

const sectionLoader = ({ module, namespace }: PageOptions) => `
const load = async () => {
  const response = await fetcher({
    plugin: manifest.id, method: "get", module: "${module}-sections", path: "/",
    args: { query: {} },
  });
  if (response.status !== 200) throw new Error("Loading sections failed.");

  return (await response.json()).items.map(item => ({
    label: item.name, value: String(item.id),
  }));
};

type Data = Awaited<ReturnType<typeof load>>;

export const route = definePluginRoute({
  load: async () => await load(),
  head: ({ t }) => ({ title: t("${namespace}.pages.create"), robots: "noindex, nofollow" }),
});
`;

export const contentFormPage = (
  page: PageOptions,
  edit: boolean,
  approval: boolean,
) => {
  const { fields, manifest, module, namespace, pages, path, title } = page;
  const sections = !edit && approval;
  const components = new Set(
    fields.map(field => {
      const [file, name] = control(field);

      return `import { ${name} } from "@vitnode/core/components/form/fields/${file}";`;
    }),
  );
  const rich = fields.some(field => field.type === "richText");
  const required = fields.some(
    field => field.type === "richText" && !field.optional,
  );
  const names = fields.map(field => field.name);
  if (sections) names.push("section");
  const back = pages.has("list") ? path : "/";
  const controls = fields.map(field => {
    const [, name] = control(field);
    const props = field.type === "richText" ? ' format="json"' : "";

    return `          { id: "${field.name}", component: props => <${name} {...props}${props} label={t("fields.${field.name}")} /> },`;
  });
  const defaults = fields.map(field => {
    const empty = emptyValue(field);
    const initial = edit ? `values.${field.name}` : empty;

    return `    ${field.name}: ${validation(field)}.default(${initial}),`;
  });

  const route = edit
    ? editLoader(page)
    : sections
      ? sectionLoader(page)
      : `
export const route = definePluginRoute({
  head: ({ t }) => ({ title: t("${namespace}.pages.create"), robots: "noindex, nofollow" }),
});
`;
  const details = pages.has("details")
    ? `      if (saved.slug !== null) {
        await navigate("${path}/" + encodeURIComponent(saved.slug));

        return;
      }`
    : "";
  const afterCreate = pages.has("mine")
    ? `    await navigate("${path}/owner/items");`
    : pages.has("edit")
      ? `    await navigate("${path}/" + saved.id + "/edit");`
      : `    await navigate("${back}");`;
  const body = edit
    ? '{loaderData.state === "ready" ? <Form key={loaderData.record.id} record={loaderData.record} /> : <p role="alert">{t(`pages.${loaderData.state}`)}</p>}'
    : sections
      ? '{loaderData.length ? <Form sections={loaderData} /> : <p role="status">{t("pages.no_sections")}</p>}'
      : "<Form />";

  return `import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { AutoForm, type AutoFormOnSubmit } from "@vitnode/core/components/form/auto-form";
${[...components].join("\n")}
${sections ? 'import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";' : ""}
import { PageTitle } from "@vitnode/core/components/ui/page-title";
${rich ? `import { emptyRichTextDocument, ${required ? "isRichTextEmpty, " : ""}zodRichTextDocument } from "@vitnode/core/content";` : ""}
import { definePluginRoute${edit || sections ? ", type PluginRoutePageProps" : ""} } from "@vitnode/core/routing";
import { useContentPublicWrite } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
${!edit || pages.has("details") ? 'import { useHrefNavigate } from "@vitnode/core/tanstack/link";' : ""}
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "${manifest}";
${route}
const Form = (${edit ? "{ record }: { record: RecordData }" : sections ? "{ sections }: { sections: Data }" : ""}) => {
  const t = useTranslations("${namespace}");
${!edit || pages.has("details") ? "  const navigate = useHrefNavigate();" : ""}
${
  edit
    ? `  const [approval, setApproval] = useState(record.approval);
  const [values, setValues] = useState(() => {
    const proposed = record.approval?.status === "pending" && record.approval.kind === "edit"
      ? record.approval.values : null;
    const overrides = z.object({
${fields.map(field => `      ${field.name}: ${validation(field)}.nullish(),`).join("\n")}
    }).catch({}).parse(proposed);

    return {
${fields.map(field => `      ${field.name}: (overrides.${field.name} === undefined ? record.values.${field.name} : overrides.${field.name}) ?? ${emptyValue(field)},`).join("\n")}
    };
  });`
    : ""
}
  const schema = z.object({
${defaults.join("\n")}
${sections ? "    section: z.enum(sections.map(item => item.value))," : ""}
  });
  const write = useContentPublicWrite({
    fields: ${JSON.stringify(names)}, uniqueField: "${title}",
${
  edit
    ? `    version: record.version,
    latestVersion: async () => {
      const response = await read(record.id);

      return response.status === 200 ? (await response.json()).version : null;
    },`
    : ""
}
  });

  const onSubmit: AutoFormOnSubmit<typeof schema> = async (${sections ? "{ section, ...input }" : "input"}, form) => {
    const saved = await write.submit(form, async ${edit ? "expectedVersion" : "()"} =>
      await fetcher({
        plugin: manifest.id, method: "${edit ? "patch" : "post"}", module: "${module}", path: "${edit ? "/{id}" : "/"}",
        args: {
          ${edit ? "params: { id: record.id }," : ""}
          body: { values: ${sections ? "{ ...input, section: Number(section) }" : "input"}${edit ? ", expectedVersion" : ""} },
        },
      }),
    );
    if (!saved) return;

${edit ? "    setApproval(saved.approval);\n    setValues(input);\n    form.reset(input);" : "    form.reset();"}
    if (saved.approval?.status === "pending") {
      toast.info(t("pages.pending"), { description: t(saved.approval.kind === "edit" ? "pages.pending_edit" : "pages.pending_create") });
    } else if (saved.status !== "published") {
      toast.info(t("pages.draft"), { description: t("pages.private") });
    } else {
      toast.success(t("pages.saved"), { description: input.${title} });
${details}
    }
${edit ? "" : afterCreate}
  };

  return (
    <>
${
  edit
    ? `      {approval?.status === "pending" && <p role="status">{t(approval.kind === "edit" ? "pages.pending_edit" : "pages.pending_create")}</p>}
      {approval?.status === "rejected" && <p role="alert">{t("pages.rejected")} {approval.reason}</p>}
      {write.conflict}`
    : ""
}
      <AutoForm
        fields={[
${sections ? '          { id: "section", component: props => <AutoFormSelect {...props} label={t("pages.section")} labels={sections} /> },' : ""}
${controls.join("\n")}
        ]}
        formSchema={schema}
        onSubmit={onSubmit}
        submitButtonProps={{ children: <><FloppyDiskIcon aria-hidden weight="duotone" />{t("pages.save")}</>, className: "self-start" }}
      />
    </>
  );
};

const Page = (${edit || sections ? "{ loaderData }: PluginRoutePageProps<Data>" : ""}) => {
  const t = useTranslations("${namespace}");

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <PageTitle back={{ href: "${back}", label: t("pages.back") }} h1={t("pages.${edit ? "edit" : "create"}")} />
      ${body}
    </div>
  );
};

export default Page;
`;
};
