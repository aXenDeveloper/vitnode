import { asc, eq, sql } from "drizzle-orm";

import type {
  AnyContentTypeDefinition,
  ContentFieldDescriptor,
} from "@/content/types";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { contentTypeName } from "@/content/admin/labels";
import { core_content_containers } from "@/database/content-containers";

import type { Visitor } from "./api.server";
import type { TrialAnswer, TrialFindings, TrialLine } from "./findings";
import type { Member, TrialPeople } from "./people.server";

import { contentValue, TEXT } from "./content-values";
import { blockedBy, listed, messageOf, TrialSkipped } from "./findings";
import { CORE } from "./people.server";

/** Containers asked before giving up on one that takes members' posts. */
const MAX_CONTAINERS = 6;

/** Another member may not even see the record, which answers as missing. */
const REFUSED = [403, 404];
const OK = [200];

/** What a member or a moderator may do to a record besides reading it. */
export type ContentAction = "close" | "delete" | "edit" | "hide";

export interface ContentTarget {
  definition: AnyContentTypeDefinition;
  pluginId: string;
}

export interface ContentRecord extends ContentTarget {
  author: Member | null;
  /** The photo in its text. */
  photo?: { id: number; url: string };
  id: number | string;
  values: Record<string, unknown>;
  version?: number;
}

const ACTIONS: Readonly<
  Record<ContentAction, (definition: AnyContentTypeDefinition) => boolean>
> = {
  close: ({ close }) => close.enabled,
  delete: ({ publicWrite }) => publicWrite.enabled,
  edit: ({ publicWrite }) => publicWrite.update.enabled,
  hide: ({ visibility }) => visibility.enabled,
};

export const nameOf = ({ definition }: ContentTarget): string =>
  contentTypeName(definition.id).toLowerCase();

const shortName = (pluginId: string): string =>
  pluginId.split("/").at(-1) ?? pluginId;

const pathOf = (
  { definition, pluginId }: ContentTarget,
  rest: string,
): string => `${pluginId}/content/${definition.publicApi.path}${rest}`;

/** Every content type visitors can read, with the plugin that has it. */
export const publicContentOf = (
  plugins: VitNodeApiConfig["plugins"],
): ContentTarget[] =>
  plugins.flatMap(({ contentTypes = [], pluginId }) =>
    contentTypes
      .filter(({ publicApi }) => publicApi.enabled)
      .map(definition => ({ definition, pluginId })),
  );

const firstOf = (
  body: unknown,
  list: "edges" | "items",
): Record<string, unknown> | undefined =>
  (body as Partial<Record<typeof list, Record<string, unknown>[]>> | null)?.[
    list
  ]?.[0];

/** Writes, reacts and moderates through the public content routes. */
export class ContentTrial {
  constructor({
    config,
    findings,
    people,
    types,
  }: {
    config: VitNodeApiConfig;
    findings: TrialFindings;
    people: TrialPeople;
    types: readonly ContentTarget[];
  }) {
    this.db = config.dbProvider;
    this.findings = findings;
    this.people = people;
    this.types = types;
  }
  private readonly db: VitNodeApiConfig["dbProvider"];
  private readonly findings: TrialFindings;
  /** What the site's search finds right after it was posted. */
  private readonly found: string[] = [];
  /** The container of each definition that took a member's post. */
  private readonly openContainers = new Map<string, number>();
  private readonly people: TrialPeople;
  private readonly types: readonly ContentTarget[];

  private async containersOf(definitionId: string): Promise<number[]> {
    const open = this.openContainers.get(definitionId);
    if (open !== undefined) return [open];
    const rows = await this.db
      .select({ id: core_content_containers.id })
      .from(core_content_containers)
      .where(eq(core_content_containers.definitionId, definitionId))
      .orderBy(asc(core_content_containers.id))
      .limit(MAX_CONTAINERS);

    return rows.map(({ id }) => id);
  }

  /** A record that is on the site already, or one a member writes now. */
  async recordOf(target: ContentTarget): Promise<ContentRecord> {
    if (target.definition.publicWrite.create.enabled) {
      return (await this.write(target)).record;
    }
    const answer = await this.people
      .guest()
      .send("GET", pathOf(target, "?first=1"));
    const item =
      answer.status === 200 ? firstOf(answer.body, "edges") : undefined;
    if (!item) {
      throw new TrialSkipped(
        `there is no ${nameOf(target)} on the site that everyone can read`,
      );
    }

    return {
      ...target,
      author: null,
      id: item.id as number | string,
      values: {},
    };
  }

  /** What the public form needs, and the container it goes into, if any. */
  private async formOf(
    target: ContentTarget,
    given: ContentRecord | undefined,
  ): Promise<{
    container?: { definitionId: string; name: string };
    values: Record<string, unknown>;
  }> {
    const fields = target.definition.fields as Record<
      string,
      ContentFieldDescriptor
    >;
    const values: Record<string, unknown> = {};
    let container: undefined | { definitionId: string; name: string };
    for (const name of target.definition.publicWrite.create.fields) {
      const field = fields[name];
      const isRequired =
        field.required ||
        ((field.kind === "relation" || field.kind === "user") &&
          (field.min ?? 0) > 0);
      if (!isRequired) continue;
      if (field.kind === "container") {
        container = { definitionId: field.definition.id, name };
        continue;
      }
      if (field.kind === "relation") {
        const { id } = field.target();
        const parent = this.types.find(type => type.definition.id === id);
        if (!parent) {
          throw new TrialSkipped(
            `a ${nameOf(target)} needs a ${contentTypeName(id).toLowerCase()}, which only staff see`,
          );
        }
        const record: ContentRecord =
          given?.definition.id === id ? given : await this.recordOf(parent);
        values[name] = field.multiple ? [record.id] : record.id;
        continue;
      }
      values[name] = contentValue(field);
      if (values[name] === undefined) {
        throw new TrialSkipped(
          `a ${nameOf(target)} needs a ${field.kind} as its ${name}`,
        );
      }
    }

    return { ...(container ? { container } : {}), values };
  }

  /** The values with a photo the member uploads into the text, as the editor does. */
  private async withPhoto(
    { definition }: ContentTarget,
    author: Member,
    values: Record<string, unknown>,
  ): Promise<Pick<ContentRecord, "photo" | "values">> {
    const fields = definition.fields as Record<string, ContentFieldDescriptor>;
    const text = Object.keys(values).find(
      name => fields[name].kind === "richText",
    );
    if (text === undefined) return { values };
    const { id, refused, url } = await this.people.picture(author);
    if (refused !== null || url === undefined) return { values };
    const document = values[text] as { content: unknown[] };

    return {
      photo: { id, url },
      values: {
        ...values,
        [text]: {
          ...document,
          content: [
            ...document.content,
            { attrs: { alt: "", src: url }, type: "image" },
          ],
        },
      },
    };
  }

  /** What a guest finds and sees of something a member has just posted. */
  private async tryFinding({
    definition,
    id,
    photo,
    pluginId,
  }: ContentRecord): Promise<{ hasPhoto: boolean; isFound: boolean }> {
    const guest = this.people.guest();
    await this.people.settle();
    const query = new URLSearchParams({
      search: TEXT,
      sort: "newest",
      types: definition.id,
    });
    const { body } = await guest.send(
      "GET",
      `${CORE}/search?${query.toString()}`,
    );
    const { edges = [] } = body as { edges?: { itemId: unknown }[] };
    const { slugField } = definition.publicApi;
    let hasPhoto = false;
    if (photo && slugField !== "") {
      const [row] = await this.db
        .select({ slug: sql<string>`${sql.identifier(slugField)}` })
        .from(sql`${sql.identifier(definition.tableName)}`)
        .where(sql`"id" = ${id}`);
      const shown = await guest.send(
        "GET",
        pathOf({ definition, pluginId }, `/${encodeURIComponent(row.slug)}`),
      );
      const text = JSON.stringify(shown.body);
      hasPhoto =
        text.includes(photo.url) ||
        text.includes(`/files/${String(photo.id)}/`);
    }

    return {
      hasPhoto,
      isFound: edges.some(({ itemId }) => String(itemId) === String(id)),
    };
  }

  /**
   * Writes a record as an ordinary member, wherever the site lets members.
   *
   * @throws {TrialSkipped} When it lets them nowhere, which is for the site to decide.
   */
  async write(
    target: ContentTarget,
    { parent }: { parent?: ContentRecord } = {},
  ): Promise<{ held: boolean; record: ContentRecord }> {
    const name = nameOf(target);
    const { container, values } = await this.formOf(target, parent);
    const places = container
      ? (await this.containersOf(container.definitionId)).map(id => ({
          id,
          values: { ...values, [container.name]: id },
        }))
      : [{ id: null, values }];
    if (places.length === 0) {
      throw new TrialSkipped(`there is no place for a ${name} yet`);
    }

    let refusal: null | TrialAnswer = null;
    for (const place of places) {
      const [author] = await this.people.take(1);
      const withPhoto = await this.withPhoto(target, author, place.values);
      const answer = await author.send("POST", pathOf(target, ""), {
        values: withPhoto.values,
      });
      if (answer.status === 201) {
        const { id, status, version } = answer.body as {
          id: number | string;
          status: string;
          version?: number;
        };
        if (container && place.id !== null) {
          this.openContainers.set(container.definitionId, place.id);
        }

        return {
          held: status !== "published",
          record: {
            ...target,
            author,
            id,
            values: place.values,
            ...(withPhoto.photo ? { photo: withPhoto.photo } : {}),
            ...(version === undefined ? {} : { version }),
          },
        };
      }
      // A broken route is no decision of the site.
      if (answer.status >= 500) {
        this.findings.expect(answer, [201], "a member");
      }
      refusal = answer;
    }

    throw new TrialSkipped(
      `members can't add a ${name}${refusal ? ` (${blockedBy(refusal) ?? messageOf(refusal)})` : ""}`,
    );
  }

  /** The values a guest or a moderator may send where a member could. */
  async comment(
    visitor: Visitor,
    target: ContentTarget,
    parent: ContentRecord,
  ): Promise<TrialAnswer> {
    const { values } = await this.formOf(target, parent);

    return visitor.send("POST", pathOf(target, ""), { values });
  }

  async act(
    visitor: Visitor,
    action: "reopen" | "unhide" | ContentAction,
    record: ContentRecord,
  ): Promise<TrialAnswer> {
    const { definition, id, values, version } = record;
    if (action !== "edit") {
      return visitor.send("POST", pathOf(record, `/${String(id)}/${action}`));
    }

    return visitor.send("PATCH", pathOf(record, `/${String(id)}`), {
      ...(version === undefined ? {} : { expectedVersion: version }),
      values: Object.fromEntries(
        definition.publicWrite.update.fields
          .filter(name => name in values)
          .map(name => [name, values[name]]),
      ),
    });
  }

  actionsOf({ definition }: ContentTarget): ContentAction[] {
    return (["edit", "hide", "close", "delete"] as const).filter(action =>
      ACTIONS[action](definition),
    );
  }

  private async react(record: ContentRecord): Promise<null | string> {
    const { definition, id, pluginId } = record;
    const member = (await this.people.take(2)).find(
      candidate => candidate !== record.author,
    );
    if (!member) return null;
    const catalog = await member.send("GET", `${CORE}/reactions/catalog`);
    const { items = [] } = catalog.body as {
      items?: { code: string; usable: boolean }[];
    };
    const reaction = items.find(({ usable }) => usable)?.code;
    if (reaction === undefined) return null;
    const body = { id: String(id), pluginId, reaction, type: definition.id };
    const path = `${CORE}/reactions`;
    const total = async () => {
      const query = new URLSearchParams({
        ids: String(id),
        pluginId,
        type: definition.id,
      });
      const answer = await member.send("GET", `${path}?${query.toString()}`);

      return Number(firstOf(answer.body, "items")?.total ?? 0);
    };

    this.findings.expect(
      await this.people.guest().send("PUT", path, body),
      [401],
      "a guest",
    );
    const before = await total();
    for (const _ of [1, 2]) {
      const answer = await member.send("PUT", path, body);
      if (!this.findings.expect(answer, OK, "a member")) return null;
    }
    const added = (await total()) - before;
    if (added === 1) return "reaction counted once";
    this.findings.problem(
      `PUT /api/${path} twice by one member on a ${nameOf(record)}: expected 1 more reaction, got ${String(added)}`,
    );

    return null;
  }

  /** One plugin: what members write, what guests and other members can't. */
  async tryPlugin(targets: readonly ContentTarget[]): Promise<string[]> {
    const { findings, people } = this;
    const before = findings.problems.length;
    const did: string[] = [];
    const notes: string[] = [];
    const refusals = new Map<string, string[]>();
    const ordered = targets.toSorted(
      (a, b) =>
        Number(a.definition.thread.enabled) -
        Number(b.definition.thread.enabled),
    );
    let reacted: null | string = null;
    for (const target of ordered) {
      const { definition } = target;
      const isWritable = definition.publicWrite.create.enabled;
      if (!isWritable && !definition.reactions.enabled) continue;
      try {
        const record = isWritable
          ? await this.tryWriting(target, did, notes)
          : await this.recordOf(target);
        if (definition.reactions.enabled) {
          reacted = (await this.react(record)) ?? reacted;
        }
        if (record.author) {
          const [other] = (await people.take(2)).filter(
            member => member !== record.author,
          );
          for (const action of this.actionsOf(target)) {
            if (
              findings.expect(
                await this.act(other, action, record),
                REFUSED,
                "another member",
              )
            ) {
              refusals.set(action, [
                ...(refusals.get(action) ?? []),
                nameOf(target),
              ]);
            }
          }
        }
      } catch (error) {
        if (!(error instanceof TrialSkipped)) throw error;
        notes.push(`not tried: ${error.message}`);
      }
    }
    if (reacted !== null) did.push(reacted);
    const found = this.found.splice(0);
    const others = [
      ...Map.groupBy(refusals, ([, names]) => listed(names, "or")),
    ].map(
      ([names, actions]) =>
        `${listed(
          actions.map(([action]) => action),
          "or",
        )} others' ${names}`,
    );

    return [
      ...(did.length > 0 ? [`member: ${did.join(", ")}`] : []),
      ...(did.length > 0 && findings.problems.length === before
        ? ["Guest refused"]
        : []),
      ...(found.length > 0
        ? [`The site's search finds the new ${listed(found)}`]
        : []),
      ...(others.length > 0 ? [`Member cannot ${others.join(", ")}`] : []),
      ...new Set(notes),
    ];
  }

  private async tryWriting(
    target: ContentTarget,
    did: string[],
    notes: string[],
  ): Promise<ContentRecord> {
    const { held, record } = await this.write(target);
    this.findings.expect(
      await this.people.guest().send("POST", pathOf(target, ""), {
        values: record.values,
      }),
      [401],
      "a guest",
    );
    const name = nameOf(target);
    if (held) {
      did.push(name);
      notes.push(`A new ${name} waits for approval`);
    } else {
      const { hasPhoto, isFound } = await this.tryFinding(record);
      did.push(`${name}${hasPhoto ? " with an uploaded photo" : ""}`);
      if (isFound) this.found.push(name);
    }

    return record;
  }

  /** Whether new records of this type are refused an ordinary member in AdminCP. */
  async tryStaffOnly(targets: readonly ContentTarget[]): Promise<string[]> {
    const names: string[] = [];
    for (const target of targets) {
      const { definition, pluginId } = target;
      if (definition.publicWrite.create.enabled) continue;
      const [member] = await this.people.take(1);
      const path = `${pluginId}/admin/content/${definition.permissionModule}`;
      if (
        this.findings.expect(
          await member.send("POST", path, {}),
          [401, 403],
          "a member",
        )
      ) {
        names.push(nameOf(target));
      }
    }

    return names.length > 0 ? [`Only staff add a ${listed(names, "or")}`] : [];
  }
}

/** Tries what members write and react to, one line for each plugin. */
export const tryContent = async ({
  findings,
  trial,
  types,
}: {
  findings: TrialFindings;
  trial: ContentTrial;
  types: readonly ContentTarget[];
}): Promise<TrialLine[]> => {
  const lines: TrialLine[] = [];
  for (const [pluginId, targets] of Map.groupBy(types, type => type.pluginId)) {
    const line = await findings.part(shortName(pluginId), async () => [
      ...(await trial.tryPlugin(targets)),
      ...(await trial.tryStaffOnly(targets)),
    ]);
    if (line) lines.push(line);
  }

  return lines;
};
