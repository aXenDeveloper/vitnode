import type { GenerateContext } from "./generators";
import type { Workflow } from "./workflow";

import { UserError } from "../errors";
import { readParsed, specifierFor } from "./api-tree";
import {
  appendToArray,
  applyEdits,
  findConstInit,
  listImports,
  stringLiteral,
  unwrap,
} from "./ast";
import { humanize } from "./names";

const messages = {
  bookings: {
    add: "Add slot",
    book: "Book",
    cancel: "Cancel booking",
    slot: "Local date and time",
    taken: "Taken",
    mine: "Booked by you",
    empty: "No upcoming slots.",
  },
  courses: {
    add: "Add course",
    body: "Lesson",
    title: "Course title",
    enroll: "Enroll",
    complete: "Mark complete",
    completed: "Completed",
    empty: "No courses yet.",
  },
  support: {
    add: "Open ticket",
    title: "Subject",
    reply: "Reply",
    body: "Reply text",
    close: "Close ticket",
    closed: "Closed",
    staff: "Staff",
    member: "Requester",
    empty: "No tickets yet.",
  },
};

const register = (ctx: GenerateContext, flow: Workflow, namespace: string) => {
  const file = "src/routes.ts";
  const { program, source } = readParsed(ctx.plan, file);
  const init = findConstInit(program, "routes");
  const call = init === null ? null : unwrap(init);
  const imports = listImports(program);
  const known = ["definePluginRoutes", "lazy", "page"].every(name =>
    imports.some(
      entry =>
        entry.source === "@vitnode/core/routing" &&
        !entry.isType &&
        entry.locals.some(
          item => !item.isType && item.imported === name && item.local === name,
        ),
    ),
  );
  const error = () =>
    new UserError(
      `Cannot safely register ${flow.path} in ${file}. Use the scaffold's definePluginRoutes array with literal paths.`,
    );
  if (
    !known ||
    call?.type !== "CallExpression" ||
    call.callee.type !== "Identifier" ||
    call.callee.name !== "definePluginRoutes"
  )
    throw error();
  const array = call.arguments[0];
  if (array?.type !== "ArrayExpression") throw error();
  for (const entry of array.elements) {
    if (entry?.type !== "CallExpression") throw error();
    const arg = entry.arguments[0];
    if (!arg || arg.type === "SpreadElement") throw error();
    const path = stringLiteral(arg);
    if (path === null) throw error();
    if (path.replace(/\/$/, "") === flow.path)
      throw new UserError(`The route ${flow.path} already exists.`);
  }
  const route = `page("${flow.path}", {
    component: lazy(() => import("./pages/${flow.name}-workflow")),
    messages: ["${namespace}"],
    requires: "authenticated",
  })`;
  ctx.plan.update(
    file,
    applyEdits(source, appendToArray(source, array, route)),
    `register ${flow.path}`,
  );
};

const labels = (
  ctx: GenerateContext,
  { name, kind }: Workflow,
  module: string,
) => {
  const file = "src/locales/en.json";
  const source = ctx.plan.read(file);
  if (!source) throw new UserError(`Create ${file} before adding workflows.`);
  const root = JSON.parse(source) as Record<string, unknown>;
  const id = ctx.project.id;
  const plugin = root[id];
  if (!plugin || typeof plugin !== "object" || Array.isArray(plugin)) {
    throw new UserError(`Expected an object for ${id} in ${file}.`);
  }
  if (JSON.stringify(root, null, 2) !== source.trim())
    throw new UserError(
      `Format ${file} with two-space JSON before generating workflows.`,
    );
  const heading = humanize(name);
  const key = `${id}:${module}`;
  if (module in plugin || key in root || `${key}:can_manage` in root)
    throw new UserError(`Workflow labels already exist in ${file}.`);
  root[key] = heading;
  root[`${key}:can_manage`] = `Manage ${heading.toLowerCase()}`;
  root[id] = {
    ...plugin,
    [module]: {
      ...messages[kind],
      heading,
      previous: "Previous",
      next: "Next",
      error: "Could not update this page. Refresh and try again.",
      saved: "Saved",
      refreshed: "The list is up to date.",
      stale: "Saved. Refresh to see the latest changes.",
    },
  };
  ctx.plan.update(
    file,
    JSON.stringify(root, null, 2) + "\n",
    `translations for ${name}`,
  );
  return `${id}.${module}`;
};

const fields = {
  slot: '{ id: "slot", component: props => <AutoFormInput {...props} type="datetime-local" label={t("slot")} /> }',
  title:
    '{ id: "title", component: props => <AutoFormInput {...props} label={t("title")} /> }',
  body: '{ id: "body", component: props => <AutoFormTextarea {...props} label={t("body")} /> }',
};

const form = (kind: Workflow["kind"]) => {
  const booking = kind === "bookings";
  const course = kind === "courses";
  const schema = booking
    ? 'slot: z.string().min(1).refine(v => Date.parse(v) > Date.now()).default("")'
    : 'title: z.string().trim().min(1).max(200).default("")';
  const submit = booking
    ? "slot: new Date(values.slot).toISOString()"
    : "...values";
  const lesson = course
    ? ', body: z.string().trim().min(1).max(4000).default("")'
    : "";
  const inputs = booking ? fields.slot : fields.title;
  const textarea = course ? ", " + fields.body : "";
  return `<AutoForm
        formSchema={z.object({ ${schema}${lesson} })}
        fields={[${inputs}${textarea}]}
        onSubmit={async (values, form) => {
          if (await submit({ op: "add", ${submit} })) form.reset();
        }}
        submitButtonProps={{ disabled: busy, children: t("add") }}
      />`;
};

const cards = {
  bookings: `<time dateTime={item.slot}>{format.dateTime(new Date(item.slot), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</time>
          {item.mine && <span>{t("mine")}</span>}
          {item.booked && !item.mine ? <span>{t("taken")}</span> :
            <Button disabled={busy} onClick={() => void submit({ op: item.mine ? "cancel" : "book", id: item.id })}>
              {item.mine ? t("cancel") : t("book")}
            </Button>}`,
  courses: `<h2 className="font-semibold">{item.title}</h2>
          {item.body && <p className="whitespace-pre-wrap">{item.body}</p>}
          {item.completed ? <span>{t("completed")}</span> :
            <Button disabled={busy} onClick={() => void submit({ op: item.enrolled ? "complete" : "enroll", id: item.id })}>
              {item.enrolled ? t("complete") : t("enroll")}
            </Button>}`,
  support: `<h2 className="font-semibold">{item.title}</h2>
          {item.replies.map((reply, index) => <p key={index} className="whitespace-pre-wrap">
            <strong>{reply.staff ? t("staff") : t("member")}</strong> {reply.body}
          </p>)}
          {item.closed ? <span>{t("closed")}</span> : <>
            <AutoForm
              formSchema={z.object({ body: z.string().trim().min(1).max(4000).default("") })}
              fields={[${fields.body}]}
              onSubmit={async (values, form) => {
                if (await submit({ op: "reply", id: item.id, ...values })) form.reset();
              }}
              submitButtonProps={{ disabled: busy, children: t("reply") }}
            />
            {data.manage && <Button variant="outline" disabled={busy} onClick={() => void submit({ op: "close", id: item.id })}>{t("close")}</Button>}
          </>}`,
};

export const planWorkflowPage = (
  ctx: GenerateContext,
  flow: Workflow,
  module: string,
) => {
  const { kind, name } = flow;
  const namespace = labels(ctx, flow, module);
  register(ctx, flow, namespace);
  const file = `src/pages/${name}-workflow.tsx`;
  const from = (to: string) => specifierFor(ctx.project, file, to, true);
  const add = form(kind);
  const create = kind === "support" ? add : `{data.manage && ${add}}`;
  const textImport =
    kind === "bookings"
      ? ""
      : 'import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";';
  const dateImport = kind === "bookings" ? "useFormatter, " : "";
  const source = `import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
${textImport}
import { Button } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { definePluginRoute, type PluginRoutePageProps } from "@vitnode/core/routing";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { toast } from "sonner";
import { ${dateImport}useTranslations } from "use-intl";
import { z } from "zod";

import type { workflow } from "${from(`src/database/${name}.ts`)}";
import { manifest } from "${from("src/manifest.gen.ts")}";

const load = async (after?: number) => {
  const response = await fetcher({
    plugin: manifest.id, module: "${name}", path: "/", method: "get",
    args: { query: after ? { after: String(after) } : {} },
  });
  if (response.status !== 200) throw new Error("Cannot load this workflow.");

  return await response.json();
};

type Data = Awaited<ReturnType<typeof load>>;
type Action = z.input<typeof workflow.action>;

export const route = definePluginRoute<Data>({
  load: async () => await load(),
  head: ({ t }) => ({ title: t("${namespace}.heading"), robots: "noindex, nofollow" }),
});

const Page = ({ loaderData }: PluginRoutePageProps<Data>) => {
  const t = useTranslations("${namespace}");
  ${kind === "bookings" ? "const format = useFormatter();" : ""}
  const [data, setData] = useState(loaderData);
  const [cursors, setCursors] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = async (next: number[]) => {
    const current = await load(next.at(-1));
    setData(current);
    setCursors(next);
  };
  const browse = async (next: number[]) => {
    setBusy(true);
    try { await refresh(next); }
    catch { toast.error(t("error")); }
    finally { setBusy(false); }
  };
  const submit = async (body: Action) => {
    if (busy) return false;
    setBusy(true);
    let saved = false;
    try {
      const result = await fetcher({
        plugin: manifest.id, module: "${name}", path: "/", method: "post", args: { body },
      });
      saved = result.status === 204;
      await refresh(cursors);
      if (saved) toast.success(t("saved"), { description: t("refreshed") });
      else toast.error(t("error"));
    } catch { toast.error(saved ? t("stale") : t("error")); }
    finally { setBusy(false); }

    return saved;
  };

  const last = data.items.at(-1);
  return (
    <div className="container mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <PageTitle h1={t("heading")} />
      ${create}
      <section aria-busy={busy} aria-label={t("heading")} className="grid gap-3">
        {!last && <p role="status">{t("empty")}</p>}
        {data.items.map(item => <article key={item.id} className="bg-card grid gap-3 rounded-lg border p-4">
          ${cards[kind]}
        </article>)}
      </section>
      <div className="flex gap-2">
        {cursors.length > 0 && <Button variant="outline" disabled={busy} onClick={() => void browse(cursors.slice(0, -1))}>{t("previous")}</Button>}
        {last && data.items.length === 20 && <Button variant="outline" disabled={busy} onClick={() => void browse([...cursors, last.id])}>{t("next")}</Button>}
      </div>
    </div>
  );
};

export default Page;
`;
  ctx.plan.create(file, source, `interactive page ${flow.path}`);
};
