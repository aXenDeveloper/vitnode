import { and, eq, gt, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { core_files } from "@/database/files";
import { core_moderators_permissions } from "@/database/moderators";
import { core_notification_events } from "@/database/notifications";
import { core_users } from "@/database/users";
import { EDITOR_UPLOAD_FOLDER } from "@/lib/shared/editor-uploads";
import { manifest } from "@/manifest";
import { resolveRateLimiterConfig } from "@/middlewares/rate-limiter-config";

import type { TrialApi, TrialMailbox } from "./api.server";
import type { TrialAnswer } from "./findings";

import { Visitor } from "./api.server";
import { blockedBy, messageOf, TrialSkipped } from "./findings";

export const CORE = manifest.id;

/** One transparent pixel. */
const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** A picture a member has among their files. */
export interface MemberPicture {
  id: number;
  /** Why it was not uploaded like any other, `null` when it was. */
  refused: null | string;
  /** The address the editor puts into a text. */
  url?: string;
}

/** Writes a step may need from the members it takes. */
const WRITES_PER_STEP = 4;

/** A member with an account of this trial. */
export class Member extends Visitor {
  constructor(
    api: Pick<TrialApi, "fetch">,
    {
      address,
      name,
      password,
    }: { address: string; name: string; password: string },
  ) {
    super(api, { address, name });
    this.email = `${name}@example.com`;
    this.password = password;
  }
  readonly email: string;
  id = 0;
  readonly password: string;
}

const isVerified = ({ body }: TrialAnswer): boolean =>
  typeof body === "object" &&
  body !== null &&
  Reflect.get(body, "emailVerified") === true;

/** What a role or a grant adds to a temporary member. */
export interface MemberOptions {
  grants?: PermissionsStaffArgs[];
  roleId?: number;
}

/**
 * The temporary members. Each signed up through the site's own form, from an
 * address of their own, and is used only as often as the site's limits let a
 * member write.
 */
export class TrialPeople {
  constructor({
    api,
    config,
    mailbox,
  }: {
    api: Pick<TrialApi, "fetch" | "settle">;
    config: VitNodeApiConfig;
    mailbox: TrialMailbox;
  }) {
    const { contentWrite, write } = resolveRateLimiterConfig(
      config.rateLimiter,
    );
    this.api = api;
    this.db = config.dbProvider;
    this.mailbox = mailbox;
    this.maxWrites = Math.min(contentWrite.points, write.points);
  }
  /** Marks every account of this trial, so none can be mistaken for a real one. */
  readonly mark = `trial-${randomBytes(4).toString("hex")}`;
  private readonly api: Pick<TrialApi, "fetch" | "settle">;
  private count = 0;
  private readonly db: VitNodeApiConfig["dbProvider"];
  /** Settled once the site has a first account, which is an administrator's. */
  private founding: Promise<void> | undefined;
  private readonly mailbox: TrialMailbox;
  private readonly maxWrites: number;
  private readonly members: Member[] = [];
  private readonly pictures = new Map<Member, Promise<MemberPicture>>();
  private stranger: undefined | Visitor;
  private terms: undefined | { languageCode: string; version: number };

  private next() {
    this.count += 1;

    return {
      // Addresses set aside for documentation, so they are nobody's.
      address: `198.51.100.${String(this.count % 250)}`,
      name: `${this.mark}-${String(this.count)}`,
    };
  }

  /** Whether the site's limits let this person write that much more. */
  hasWritesLeft({ writes }: Visitor, needed = WRITES_PER_STEP): boolean {
    return writes === 0 || writes + needed <= this.maxWrites;
  }

  /** Somebody who is not signed in. */
  guest(): Visitor {
    if (!this.stranger || !this.hasWritesLeft(this.stranger)) {
      this.stranger = new Visitor(this.api, this.next());
    }

    return this.stranger;
  }

  /** An account that does not exist yet. */
  newMember(): Member {
    return new Member(this.api, {
      ...this.next(),
      password: `${randomBytes(12).toString("base64url")} river`,
    });
  }

  /** Sends the sign-up form, with the Terms when the site has some. */
  async signUp(member: Member): Promise<TrialAnswer> {
    const { email, name, password } = member;
    const send = async () =>
      member.send("POST", `${CORE}/users/sign_up`, {
        email,
        name,
        password,
        ...(this.terms ? { terms: { ...this.terms, accepted: true } } : {}),
      });
    const accepted = this.terms !== undefined;
    let answer = await send();
    const { body } = answer;
    if (
      answer.status === 403 &&
      typeof body === "object" &&
      body !== null &&
      "effectiveVersion" in body &&
      !accepted
    ) {
      this.terms = {
        languageCode: "en",
        version: Number(body.effectiveVersion),
      };
      answer = await send();
    }
    if (answer.status === 201) {
      member.id = Number(Reflect.get(answer.body as object, "id"));
    }

    return answer;
  }

  /** Confirms the address with the link in the email the site wrote. */
  async confirmEmail({ email, name }: Member): Promise<boolean> {
    const token = /verify-email\?token=([\w%-]+)/.exec(
      this.mailbox.get(email) ?? "",
    )?.[1];
    if (token === undefined) return false;
    const visitor = new Visitor(this.api, { ...this.next(), name });

    return (
      (
        await visitor.send("POST", `${CORE}/users/verify-email`, {
          token: decodeURIComponent(token),
        })
      ).status === 200
    );
  }

  async signIn(
    member: Member,
    password = member.password,
  ): Promise<TrialAnswer> {
    return member.send("POST", `${CORE}/users/sign_in`, {
      email: member.email,
      password,
    });
  }

  /** Which notifications about these subjects somebody gets. */
  async notified(subjects: string): Promise<Set<string>> {
    const rows = await this.db
      .selectDistinct({ type: core_notification_events.type })
      .from(core_notification_events)
      .where(
        and(
          sql`starts_with(${core_notification_events.subjectId}, ${subjects})`,
          gt(sql`cardinality(${core_notification_events.recipientIds})`, 0),
        ),
      );

    return new Set(rows.map(({ type }) => type));
  }

  /**
   * On a site without accounts the first one becomes its administrator, who
   * may do everything. None of the ordinary members can be that one.
   */
  private async found(): Promise<void> {
    const [first] = await this.db
      .select({ id: core_users.id })
      .from(core_users)
      .limit(1);
    if (!first) await this.signUp(this.newMember());
  }

  /** A new member who is signed in. @throws {TrialSkipped} When nobody can sign up. */
  async join({ grants, roleId }: MemberOptions = {}): Promise<Member> {
    await (this.founding ??= this.found());
    const member = this.newMember();
    const answer = await this.signUp(member);
    if (answer.status !== 201) {
      throw new TrialSkipped(
        `nobody can sign up (${blockedBy(answer) ?? messageOf(answer)})`,
      );
    }
    // Before the first request as this member, so nothing remembers the old role.
    if (roleId !== undefined) {
      await this.db
        .update(core_users)
        .set({ roleId })
        .where(eq(core_users.id, member.id));
    }
    if (grants) {
      await this.db
        .insert(core_moderators_permissions)
        .values({ permissions: grants, userId: member.id });
    }
    if (!isVerified(answer)) {
      if (!(await this.confirmEmail(member))) {
        throw new TrialSkipped("members have to confirm their email first");
      }
      await this.signIn(member);
    }

    return member;
  }

  private async upload(member: Member): Promise<MemberPicture> {
    const form = new FormData();
    form.set("file", new File([PICTURE], "trial.png", { type: "image/png" }));
    const answer = await member.send(
      "POST",
      `${CORE}/users/files/editor`,
      form,
    );
    if (answer.status === 200) {
      return {
        id: Number(Reflect.get(answer.body as object, "id")),
        refused: null,
        url: String(Reflect.get(answer.body as object, "url")),
      };
    }
    const [{ id }] = await this.db
      .insert(core_files)
      .values({
        folder: EDITOR_UPLOAD_FOLDER,
        key: `${EDITOR_UPLOAD_FOLDER}/${member.name}.png`,
        mimeType: "image/png",
        name: "trial.png",
        size: PICTURE.byteLength,
        userId: member.id,
      })
      .returning({ id: core_files.id });

    return { id, refused: blockedBy(answer) ?? messageOf(answer) };
  }

  /**
   * A picture of this member, uploaded through the site's own form once. Where
   * the site refuses it, it is only written down in the trial's transaction.
   */
  async picture(member: Member): Promise<MemberPicture> {
    const known = this.pictures.get(member);
    if (known) return known;
    const uploading = this.upload(member);
    this.pictures.set(member, uploading);

    return uploading;
  }

  /** Waits for what answers left to do, such as the search index. */
  async settle(): Promise<void> {
    await this.api.settle();
  }

  /** `count` ordinary members who are not each other. */
  async take(count: number): Promise<Member[]> {
    const ready = this.members
      .filter(member => this.hasWritesLeft(member))
      .sort((a, b) => a.writes - b.writes)
      .slice(0, count);
    const added = await Promise.all(
      Array.from({ length: count - ready.length }, async () => this.join()),
    );
    this.members.push(...added);

    return [...ready, ...added];
  }
}
