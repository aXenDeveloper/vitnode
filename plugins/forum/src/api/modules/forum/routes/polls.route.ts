import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  CONTENT_PUBLIC_WRITE_ISSUE_CODES,
  CONTENT_SERIAL_MAX,
  ContentPublicWriteDenied,
  ContentPublicWriteInputError,
  zodContentConflict,
  zodContentPublicWriteRejection,
} from "@vitnode/api/content";
import {
  authorizeContentPublicWrite,
  contentAuthorStanding,
  ContentFilteredError,
  createContentAccess,
  createContentPublicWriteService,
  effectiveContentPolicy,
  isContentBaseRowPublic,
  lockContentAuthorStanding,
  resolveContentPublicWriteActor,
  resolveContentRowContainer,
  runContentFilters,
  setContentSubmissionReview,
  throwContentPublicWriteError,
} from "@vitnode/api/content/server";
import { setPageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { PollRow } from "@/api/polls/service";
import type { ForumPollErrorCode, ForumPollInput } from "@/polls/contract";

import { buildRoute } from "@/api/builders";
import {
  forumPollClosedEvent,
  forumPollCreatedEvent,
  forumPollRemovedEvent,
  forumPollSuppressedEvent,
  forumPollUpdatedEvent,
  forumPollVotedEvent,
} from "@/api/event-definitions";
import { afterPollChange, pollPageCacheTag } from "@/api/polls/effects";
import { loadForumPollSettings } from "@/api/polls/forum-settings";
import { resolvePollGrants } from "@/api/polls/grants";
import {
  ballotProblem,
  checkPollTiming,
  isPollClosed,
  planOptionEdit,
  pollReviewText,
  sameBallot,
  voteBlockOf,
} from "@/api/polls/rules";
import {
  buildPollViewer,
  canSeePoll,
  eligibleVoter,
  hasBallots,
  insertPoll,
  insertPollOptions,
  loadBallot,
  loadPoll,
  loadPollOptions,
  loadPollResults,
  loadPollTopic,
  ownerMayClose,
  pollSettingsValues,
  resolvePollAccess,
  toPollDescriptor,
  writeBallot,
} from "@/api/polls/service";
import { forumRef } from "@/content/refs";
import { forum_poll_options, forum_polls } from "@/database/polls";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import {
  zodForumPollDescriptor,
  zodForumPollEditResult,
  zodForumPollError,
  pollOptions,
  pollQuestions,
  zodForumPollInput,
  zodForumPollState,
  zodForumPollVoteInput,
} from "@/polls/contract";
import {
  effectivePollResults,
  exceedsPollLimits,
} from "@/polls/forum-settings";

import { json } from "../lib/json-response";

const PRIVATE = { "Cache-Control": "private, no-store" };
const contentTypeId = topicContent.definition.id;

const zodParams = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(CONTENT_SERIAL_MAX)
    .openapi({ example: 1 }),
});

const pollError = (
  status: 400 | 401 | 403 | 404 | 409,
  code: ForumPollErrorCode,
  field: null | string = null,
): HTTPException =>
  new HTTPException(status, {
    res: Response.json({ code, field }, { status }),
  });

const errorResponse = (description: string) =>
  json(zodForumPollError, description);

/** The plain text of a poll the word filter checks, keyed by its field path. */
const pollTexts = (poll: ForumPollInput): Record<string, string> => ({
  ...(poll.title && { "poll.title": poll.title }),
  ...(poll.description && { "poll.description": poll.description }),
  ...Object.fromEntries(
    pollQuestions(poll).flatMap((group, i) => {
      const path = i === 0 ? "poll" : `poll.additionalQuestions.${i - 1}`;
      return [
        [`${path}.question`, group.question],
        ...group.options.map((option, index) => [
          `${path}.options.${index}.label`,
          option.label,
        ]),
      ];
    }),
  ),
});

/** The poll with the word filter's replacements, checked again. */
const applyPollTexts = (
  poll: ForumPollInput,
  texts: Record<string, unknown>,
): ForumPollInput => {
  const replace = (
    group: Pick<ForumPollInput, "question" | "options">,
    path: string,
  ) => ({
    options: group.options.map((option, index) => ({
      ...option,
      label: texts[`${path}.options.${index}.label`] ?? option.label,
    })),
    question: texts[`${path}.question`] ?? group.question,
  });
  const filtered = zodForumPollInput.safeParse({
    ...poll,
    ...replace(poll, "poll"),
    title: texts["poll.title"] ?? poll.title,
    description: texts["poll.description"] ?? poll.description,
    additionalQuestions: poll.additionalQuestions?.map((extra, i) => ({
      ...extra,
      ...replace(extra, `poll.additionalQuestions.${i}`),
    })),
  });
  if (!filtered.success) {
    // A replacement emptied a label or made two the same.
    throw new ContentPublicWriteInputError({
      contentTypeId,
      field: "poll",
      message: "The poll is not valid after the word filter.",
    });
  }

  return filtered.data;
};

/**
 * The topic, its poll and the viewer's relation to them: `null` when the topic
 * has no poll they may see, the same for a missing poll and a hidden one. A
 * `404` when they may not see the topic.
 */
const findVisiblePoll = async (c: Context, topicId: number) => {
  const db = c.get("db");
  const topic = await loadPollTopic(db, topicId);
  if (!topic) throw pollError(404, "not_found");
  const [stored, access] = await Promise.all([
    loadPoll(db, topicId),
    resolvePollAccess(c, topic),
  ]);
  if (!canSeePoll(access, { heldAt: null, suppressedAt: null })) {
    throw pollError(404, "not_found");
  }
  if (!stored || !canSeePoll(access, stored)) return null;
  const settings = await loadForumPollSettings(c, topic.forum);
  const poll = {
    ...stored,
    results: effectivePollResults(stored.results, settings),
  };

  return { access, poll, topic };
};

type VisiblePoll = NonNullable<Awaited<ReturnType<typeof findVisiblePoll>>>;

/** {@link findVisiblePoll}, or a `404` when there is no poll to act on. */
const loadVisiblePoll = async (
  c: Context,
  topicId: number,
): Promise<VisiblePoll> => {
  const visible = await findVisiblePoll(c, topicId);
  if (!visible) throw pollError(404, "not_found");

  return visible;
};

const describePollState = async (c: Context, { access, poll }: VisiblePoll) => {
  const db = c.get("db");
  const [options, locked] = await Promise.all([
    loadPollOptions(db, poll.id),
    poll.historicalResults ? true : hasBallots(db, poll.id),
  ]);
  const now = new Date();

  return {
    poll: toPollDescriptor(poll, options, locked, now),
    viewer: await buildPollViewer(c, { access, locked, now, options, poll }),
  };
};

/** The poll with the viewer's state, as every poll write answers. */
const pollStateOf = async (c: Context, topicId: number) =>
  await describePollState(c, await loadVisiblePoll(c, topicId));

const requireUser = (c: Context) => {
  const user = c.get("user");
  if (!user) throw pollError(401, "sign_in");

  return user;
};

/**
 * Refuses a member who may not start topics in the forum, before anything
 * about that forum's polls is answered: a forum they may not see is a `404`,
 * like one that never existed. The writer checks the same rule again.
 */
const assertMayStartTopicIn = async (c: Context, forumId: number) => {
  const access = createContentAccess(c);
  if (await access.canScope(forumRef.id, forumId, "create")) return;

  const visible = await access.canScope(forumRef.id, forumId, "view");
  throwContentPublicWriteError(
    new ContentPublicWriteDenied({
      contentTypeId,
      issue: visible ? CONTENT_PUBLIC_WRITE_ISSUE_CODES.accessDenied : null,
      reason: visible ? "forbidden" : "notFound",
    }),
    { action: "create", contentTypeId },
  );
};

/**
 * Starts a topic with a poll, in one transaction: the topic goes through the
 * same public writer as `POST /content/topics` - ownership, the forum's
 * access and policies, approvals, the word filter for the poll's text too,
 * new-member links and spam checks - and the poll is written beside it. A
 * poll that cannot be written rolls the topic back. Needs a role allowed to
 * start polls.
 */
export const createTopicWithPollRoute = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path: "/topics/poll",
    description:
      "Start a topic with a poll in one transaction, as the signed-in member",
    request: {
      body: {
        content: {
          "application/json": {
            schema: z.object({
              topic: topicContent.schemas.publicWrite.createBody,
              poll: zodForumPollInput,
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      201: json(
        topicContent.schemas.publicWrite.record,
        "The topic, live or waiting for review, with its poll",
      ),
      400: json(zodContentPublicWriteRejection, "Invalid topic or poll"),
      401: json(zodContentPublicWriteRejection, "Not signed in"),
      403: json(
        zodContentPublicWriteRejection,
        "No role allowed to start polls or topics in the forum",
      ),
      404: json(
        zodContentPublicWriteRejection,
        "No such forum, or one the member may not see",
      ),
      409: json(zodContentConflict, "A unique value is taken"),
      422: json(
        zodContentPublicWriteRejection,
        "Refused by the word filter or the new-member link rules",
      ),
    },
  },
  handler: async c => {
    const { poll, topic } = c.req.valid("json");
    const rejection = (
      status: 400 | 401 | 403,
      code:
        | "CONTENT_FORBIDDEN"
        | "CONTENT_INVALID_INPUT"
        | "CONTENT_UNAUTHENTICATED",
      issue: { code: string; field: null | string; message: string },
    ) =>
      new HTTPException(status, {
        res: Response.json(
          { code, contentTypeId, issues: [issue] },
          { status },
        ),
      });

    const user = c.get("user");
    if (!user) {
      throw rejection(401, "CONTENT_UNAUTHENTICATED", {
        code: "sign_in",
        field: null,
        message: "Sign in to start a topic.",
      });
    }
    if (!(await resolvePollGrants(c)).canCreate) {
      throw rejection(403, "CONTENT_FORBIDDEN", {
        code: "not_allowed",
        field: "poll",
        message: "None of your roles may start polls.",
      });
    }
    await assertMayStartTopicIn(c, topic.values.forum);
    const forumSettings = await loadForumPollSettings(c, topic.values.forum);
    if (!forumSettings.polls) {
      throw rejection(403, "CONTENT_FORBIDDEN", {
        code: "polls_disabled",
        field: "poll",
        message: "This forum does not take polls.",
      });
    }
    if (exceedsPollLimits(poll, forumSettings)) {
      throw rejection(400, "CONTENT_INVALID_INPUT", {
        code: "forum_limit",
        field: "poll",
        message: "Too many questions or choices for this forum.",
      });
    }
    if (poll.results === "always" && !forumSettings.resultsBeforeVote) {
      throw rejection(400, "CONTENT_INVALID_INPUT", {
        code: "results_not_allowed",
        field: "poll.results",
        message: "This forum shows poll results only after voting.",
      });
    }
    const [timing] = checkPollTiming(poll, new Date());
    if (timing) {
      throw rejection(400, "CONTENT_INVALID_INPUT", {
        code: timing.message,
        field: timing.field,
        message: timing.message,
      });
    }

    let pollId: null | number = null;
    try {
      const record = await createContentPublicWriteService({
        c,
        model: topicContent,
        pluginId: manifest.id,
      }).create(topic.values, {
        contribution: {
          texts: pollTexts(poll),
          write: async (tx, { itemId, texts }) => {
            const filtered = applyPollTexts(poll, texts);
            pollId = await insertPoll(tx, Number(itemId), filtered);

            return { review: { poll: pollReviewText(filtered) } };
          },
        },
      });

      if (pollId !== null) {
        await c.get("events").emit(forumPollCreatedEvent, {
          actorId: user.id,
          forumId: topic.values.forum,
          pollId,
          topicId: record.id,
        });
      }

      return c.json(record, 201);
    } catch (error) {
      return throwContentPublicWriteError(error, {
        action: "create",
        contentTypeId,
      });
    }
  },
});

/**
 * A topic's poll as everyone sees it: the question, choices and rules, and the
 * totals once it is closed. Never a voter, nor a count while it is open - safe
 * for the shared HTML of a topic page, which is tagged with it. `poll: null`
 * when the topic has none, or the viewer may not see it.
 */
export const topicPollRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/poll",
    description:
      "A topic's poll as every reader sees it: question, choices and rules, with the totals once it is closed",
    request: { params: zodParams },
    responses: {
      200: json(
        z.object({ poll: zodForumPollDescriptor.nullable() }),
        "The poll, or null",
      ),
      400: { description: "Invalid topic id" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    setPageCacheTags(c, [pollPageCacheTag(id)]);
    const db = c.get("db");
    const topic = await loadPollTopic(db, id);
    const poll = topic ? await loadPoll(db, id) : null;
    if (!topic || !poll) return c.json({ poll: null }, 200);
    const access = await resolvePollAccess(c, topic);
    // Only what every reader of a public topic sees: the author's or a
    // moderator's view of a draft goes through `/viewer`.
    if (
      !access.topic.isPublic ||
      !access.canRead ||
      poll.heldAt !== null ||
      poll.suppressedAt !== null
    ) {
      return c.json({ poll: null }, 200, PRIVATE);
    }
    const [options, locked, settings] = await Promise.all([
      loadPollOptions(db, poll.id),
      poll.historicalResults ? true : hasBallots(db, poll.id),
      loadForumPollSettings(c, topic.forum),
    ]);
    const shown = {
      ...poll,
      results: effectivePollResults(poll.results, settings),
    };

    const descriptor = toPollDescriptor(shown, options, locked, new Date());
    // Nobody votes in a closed poll and everyone sees its totals, so they are
    // safe in shared HTML. Reopening it expires that HTML.
    const finalResults = descriptor.closedAt
      ? await loadPollResults(db, poll, options)
      : undefined;

    return c.json({ poll: { ...descriptor, finalResults } }, 200);
  },
});

/**
 * The poll with the viewer's own state: their ballot, whether and why they
 * may vote, and the totals the poll's rules let them see. Both are `null` when
 * the topic has no poll they may see. Private and never cached.
 */
export const topicPollViewerRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/poll/viewer",
    description:
      "A topic's poll with the viewer's ballot, voting state and the totals they may see",
    request: { params: zodParams },
    responses: {
      200: json(
        zodForumPollState,
        "The poll and the viewer's state, both null without a poll they may see",
      ),
      400: { description: "Invalid topic id" },
      404: errorResponse("No topic the viewer may see"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const visible = await findVisiblePoll(c, id);

    return c.json(
      visible
        ? await describePollState(c, visible)
        : { poll: null, viewer: null },
      200,
      PRIVATE,
    );
  },
});

/**
 * Casts the viewer's ballot, or replaces it where the poll allows changes:
 * the complete set of chosen options. In one transaction that locks the poll
 * row first - so a close, an edit and other ballots wait their turn - it
 * checks the member's role, the forum's access, the topic's publication and
 * closure, the deadline by the server's clock and every option. Sending the
 * ballot they already have succeeds and changes nothing, even where changes
 * are not allowed.
 */
export const voteTopicPollRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/poll/vote",
    description: "Cast or replace the viewer's ballot in a topic's poll",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: zodForumPollVoteInput.extend({
              /** The poll version the ballot was chosen from. */
              pollVersion: z.number().int().positive(),
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodForumPollState, "The poll after the ballot"),
      400: errorResponse("An option is unknown, repeated or too many"),
      401: errorResponse("Not signed in"),
      403: errorResponse("The viewer may not vote in this poll now"),
      404: errorResponse("No poll the viewer may see"),
      409: errorResponse("The ballot or the poll changed since it was read"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { id } = c.req.valid("param");
    const { expectedRevision, optionIds, pollVersion, publicVoteConsent } =
      c.req.valid("json");
    const db = c.get("db");

    const [{ access }, grants] = await Promise.all([
      loadVisiblePoll(c, id),
      resolvePollGrants(c),
    ]);
    if (
      grants.canVote &&
      !(await eligibleVoter(c, access.topic.forum, new Date()))
    ) {
      throw pollError(403, "ineligible");
    }

    const outcome = await db.transaction(async tx => {
      // Lock order: topic (share), then poll (update), then the ballot.
      const topic = await loadPollTopic(tx, id, "share");
      // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
      const poll = await loadPoll(tx, id, true);
      if (!topic || !poll) throw pollError(404, "not_found");

      if (topic.forum !== access.topic.forum)
        throw pollError(409, "version_conflict");
      const now = new Date();
      const ballot = await loadBallot(tx, poll.id, user.id, true);
      const block = voteBlockOf({
        canVote: grants.canVote,
        // An identical retry is decided below, before "already voted".
        hasBallot: false,
        now,
        poll,
        signedIn: true,
        topic: {
          closedAt: topic.closedAt,
          isPublic: access.canRead && isContentBaseRowPublic(topic),
        },
      });
      if (block) throw pollError(403, block);
      // Chosen from settings that changed since: read the poll again.
      if (poll.version !== pollVersion)
        throw pollError(409, "version_conflict");

      if (poll.presentation?.publicVotes && !publicVoteConsent)
        throw pollError(400, "public_consent");
      const options = await loadPollOptions(tx, poll.id);
      const problem = ballotProblem(
        poll,
        optionIds,
        options.map(option => option.id),
      );
      if (problem) throw pollError(400, problem, "optionIds");

      const ranked = poll.presentation?.ranked === true;
      if (ranked && optionIds.length !== options.length)
        throw pollError(400, "ballot_size", "optionIds");
      if (
        ballot &&
        sameBallot(ballot.optionIds, optionIds) &&
        (!ranked ||
          ballot.optionIds.every(
            (choice, index) => choice === optionIds[index],
          ))
      ) {
        return { changed: false, forumId: topic.forum, pollId: poll.id };
      }
      if (ballot && !poll.allowVoteChange) {
        throw pollError(403, "already_voted");
      }
      if ((ballot?.revision ?? 0) !== expectedRevision) {
        throw pollError(409, "ballot_stale");
      }

      await writeBallot(tx, {
        optionIds,
        pollId: poll.id,
        previous: ballot,
        ranked,
        publicConsent:
          !!poll.presentation?.publicVotes && publicVoteConsent === true,
        userId: user.id,
      });

      return { changed: true, forumId: topic.forum, pollId: poll.id };
    });

    if (outcome.changed) {
      await c.get("events").emit(forumPollVotedEvent, {
        forumId: outcome.forumId,
        pollId: outcome.pollId,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: false, topicId: id });
    }

    return c.json(await pollStateOf(c, id), 200, PRIVATE);
  },
});

/**
 * Whether the viewer may change the poll's settings, and whether their change
 * needs a moderator: the same rules as editing the topic - its author within
 * their roles' edit window, or a moderator with `can_edit` in its forum - and
 * the forum's edit policy for the author's change of a published topic.
 */
const authorizePollEdit = async (
  c: Context,
  topicId: number,
  adding = false,
) => {
  const user = requireUser(c);
  const db = c.get("db");
  const topic = await loadPollTopic(db, topicId);
  if (!topic) throw pollError(404, "not_found");
  const [access, poll] = await Promise.all([
    resolvePollAccess(c, topic),
    loadPoll(db, topicId),
  ]);
  if (adding) {
    if (!access.canRead || !access.topic.isPublic)
      throw pollError(404, "not_found");
    if (poll) throw pollError(409, "version_conflict");
    if (!(await resolvePollGrants(c)).canCreate)
      throw pollError(403, "not_allowed");
  } else if (!poll || !canSeePoll(access, poll))
    throw pollError(404, "not_found");

  const container = await resolveContentRowContainer(
    c,
    db,
    topicContent.definition,
    topic,
  );
  const policy = effectiveContentPolicy(topicContent.definition, container);
  const actor = resolveContentPublicWriteActor(c);
  const decision = actor
    ? await authorizeContentPublicWrite(c, {
        action: "update",
        actor,
        container,
        definition: topicContent.definition,
        pluginId: manifest.id,
        policy,
        row: topic,
      })
    : null;
  if (!decision?.allowed) throw pollError(403, "not_allowed");
  if (decision.via === "owner" && !(await resolvePollGrants(c)).canCreate) {
    throw pollError(403, "not_allowed");
  }
  if (
    access.isAuthor &&
    (await contentAuthorStanding(c, user.id)) === "refused"
  ) {
    throw pollError(403, "posting_restricted");
  }

  const review =
    decision.via === "owner" &&
    topic.status === "published" &&
    policy?.policy.edits === "approve" &&
    !access.canApprove;

  return { access, review, topic, user };
};

/**
 * Changes a poll's question, choices or rules before its first ballot, with
 * the version the editor read. A kept choice keeps its id. The text goes
 * through the word filter; where the forum reviews the author's edits - or
 * the filter asks for review - the change is held apart from the live poll
 * until a moderator applies it. A held poll whose deadline is corrected is
 * shown again. Once anyone voted the poll is frozen: `409 locked`.
 */
export const updateTopicPollRoute = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "patch",
    path: "/topics/{id}/poll",
    description:
      "Change a topic's poll before its first ballot, as its author or a moderator",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              poll: zodForumPollInput,
              expectedVersion: z.number().int().nonnegative(),
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodForumPollEditResult, "The poll after the change"),
      400: errorResponse("Invalid poll"),
      401: errorResponse("Not signed in"),
      403: errorResponse("Not the author, and not a moderator"),
      404: errorResponse("No poll the viewer may see"),
      409: errorResponse("The poll has ballots, or changed since it was read"),
      422: json(zodContentPublicWriteRejection, "Refused by the word filter"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { expectedVersion, poll: input } = c.req.valid("json");
    const adding = expectedVersion === 0;
    const { access, review, topic, user } = await authorizePollEdit(
      c,
      id,
      adding,
    );
    const limits = await loadForumPollSettings(c, topic.forum);
    if (adding && !limits.polls) throw pollError(403, "polls_disabled");
    if (exceedsPollLimits(input, limits))
      throw pollError(400, "forum_limit", "poll");
    if (input.results === "always" && !limits.resultsBeforeVote) {
      throw pollError(400, "results_not_allowed", "poll.results");
    }
    const [timing] = checkPollTiming(input, new Date());
    if (timing) throw pollError(400, "closes_at_past", timing.field);

    const texts = pollTexts(input);
    const outcome = await runContentFilters(c, {
      definition: topicContent.definition,
      extraTextFields: Object.keys(texts),
      values: texts,
    });
    if (outcome.action === "reject") {
      return throwContentPublicWriteError(
        new ContentFilteredError({ contentTypeId, issues: outcome.issues }),
        { action: "update", contentTypeId },
      );
    }
    const poll = applyPollTexts(input, outcome.values);

    const { pollId, proposed } = await c.get("db").transaction(async tx => {
      // A sanction on the author counts however they may moderate this forum.
      const standing = access.isAuthor
        ? await lockContentAuthorStanding(tx, user.id)
        : "allowed";
      if (standing === "refused") throw pollError(403, "posting_restricted");
      const forced = standing === "approval" && topic.status === "published";
      const proposed = review || forced || outcome.action === "moderate";
      if (adding) {
        if (proposed) throw pollError(403, "posting_restricted");
        const currentTopic = await loadPollTopic(tx, id, "update");
        if (
          !currentTopic ||
          !isContentBaseRowPublic(currentTopic) ||
          currentTopic.forum !== topic.forum ||
          currentTopic.author !== topic.author ||
          currentTopic.closedAt !== null ||
          (await loadPoll(tx, id, true))
        ) {
          throw pollError(409, "version_conflict");
        }
        if (pollOptions(poll).some(option => option.id !== undefined)) {
          throw pollError(400, "unknown_option", "poll.options");
        }
        return { pollId: await insertPoll(tx, id, poll), proposed: false };
      }
      const current = await loadPoll(tx, id, true);
      if (!current) throw pollError(404, "not_found");
      if (current.version !== expectedVersion) {
        throw pollError(409, "version_conflict");
      }
      if (current.historicalResults || (await hasBallots(tx, current.id)))
        throw pollError(409, "locked");
      const options = await loadPollOptions(tx, current.id);
      const plan = planOptionEdit(options, pollOptions(poll));
      if (plan.error) throw pollError(400, plan.error, "poll.options");

      if (proposed) {
        await tx
          .update(forum_polls)
          .set({
            proposalRequirement: forced ? "author_sanction" : null,
            proposed: poll,
            proposedAt: new Date(),
          })
          .where(eq(forum_polls.id, current.id));

        return { pollId: current.id, proposed };
      }

      await applyPollEdit(tx, current, poll, plan);
      // A topic still waiting for review shows the moderator the new poll.
      await setContentSubmissionReview(tx, topicContent.definition, id, {
        poll: pollReviewText(poll),
      });

      return { pollId: current.id, proposed };
    });

    if (adding) {
      await c.get("events").emit(forumPollCreatedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    } else if (!proposed) {
      await c.get("audit").record({
        action: "poll.updated",
        area: access.isAuthor ? undefined : "moderator",
        target: { id: pollId, label: poll.question, type: "poll" },
      });
      await c.get("events").emit(forumPollUpdatedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    }

    return c.json({ ...(await pollStateOf(c, id)), proposed }, 200, PRIVATE);
  },
});

/** Writes an edit's settings and options, bumping the version, inside `tx`. */
const applyPollEdit = async (
  tx: ContentDatabase,
  current: Pick<PollRow, "id" | "version">,
  poll: ForumPollInput,
  plan: Extract<ReturnType<typeof planOptionEdit>, { error: null }>,
) => {
  const pollId = current.id;
  const closesAt = poll.closesAt === null ? null : new Date(poll.closesAt);
  await tx
    .update(forum_polls)
    .set({
      ...pollSettingsValues(poll),
      // A corrected deadline releases a poll held for an expired one.
      ...(closesAt === null || closesAt.getTime() > Date.now()
        ? { heldAt: null }
        : {}),
      proposalRequirement: null,
      proposed: null,
      proposedAt: null,
      updatedAt: new Date(),
      version: current.version + 1,
    })
    .where(eq(forum_polls.id, pollId));
  if (plan.remove.length > 0) {
    await tx
      .delete(forum_poll_options)
      .where(
        and(
          eq(forum_poll_options.pollId, pollId),
          inArray(forum_poll_options.id, plan.remove),
        ),
      );
  }
  for (const option of plan.update) {
    // One connection: a transaction can't run these in parallel.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await tx
      .update(forum_poll_options)
      .set({ label: option.label, position: option.position })
      .where(
        and(
          eq(forum_poll_options.pollId, pollId),
          eq(forum_poll_options.id, option.id),
        ),
      );
  }
  await insertPollOptions(tx, pollId, plan.insert);
};

/**
 * Applies or discards an edit the author's change left waiting, as a moderator
 * who reviews submissions (`can_approve`) in the topic's forum. The decision
 * names the change it was made on by its `proposedAt`: one the author replaced
 * since is a `409`. Applying it still needs a poll without ballots.
 */
export const decideTopicPollProposalRoute = buildRoute({
  route: {
    method: "post",
    path: "/topics/{id}/poll/proposal",
    description:
      "Apply or discard a waiting change to a topic's poll, as a moderator",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              apply: z.boolean(),
              /** `viewer.proposal.proposedAt` of the change that was reviewed. */
              proposedAt: z.iso.datetime(),
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodForumPollState, "The poll after the decision"),
      401: errorResponse("Not signed in"),
      403: errorResponse("Not a moderator who reviews this forum"),
      404: errorResponse("No poll the viewer may see"),
      409: errorResponse(
        "No waiting change, it changed since it was read, or the poll has ballots",
      ),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { id } = c.req.valid("param");
    const { apply, proposedAt } = c.req.valid("json");
    const { access, topic } = await loadVisiblePoll(c, id);
    if (!access.canApprove) throw pollError(403, "not_allowed");
    const limits = await loadForumPollSettings(c, topic.forum);

    const pollId = await c.get("db").transaction(async tx => {
      const standing =
        apply && access.isAuthor
          ? await lockContentAuthorStanding(tx, user.id)
          : "allowed";
      const current = await loadPoll(tx, id, true);
      if (!current) throw pollError(404, "not_found");
      const proposal = zodForumPollInput.safeParse(current.proposed);
      if (!current.proposed || !proposal.success) {
        throw pollError(409, "no_proposal");
      }
      // The author may replace a waiting change: decide only on the one read.
      if (current.proposedAt?.toISOString() !== proposedAt) {
        throw pollError(409, "version_conflict");
      }
      // What a sanction sent to review needs another person.
      if (
        apply &&
        access.isAuthor &&
        (current.proposalRequirement !== null || standing !== "allowed")
      ) {
        throw pollError(403, "not_allowed");
      }
      if (apply) {
        if (exceedsPollLimits(proposal.data, limits))
          throw pollError(409, "forum_limit", "poll");
        if (current.historicalResults || (await hasBallots(tx, current.id)))
          throw pollError(409, "locked");
        const plan = planOptionEdit(
          await loadPollOptions(tx, current.id),
          pollOptions(proposal.data),
        );
        if (plan.error) throw pollError(409, "unknown_option");
        await applyPollEdit(tx, current, proposal.data, plan);
        await setContentSubmissionReview(tx, topicContent.definition, id, {
          poll: pollReviewText(proposal.data),
        });
      } else {
        await tx
          .update(forum_polls)
          .set({ proposalRequirement: null, proposed: null, proposedAt: null })
          .where(eq(forum_polls.id, current.id));
      }

      return current.id;
    });

    await c.get("audit").record({
      action: apply ? "poll.proposal.applied" : "poll.proposal.discarded",
      area: "moderator",
      target: { id: pollId, type: "poll" },
    });
    if (apply) {
      await c.get("events").emit(forumPollUpdatedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    }

    return c.json(await pollStateOf(c, id), 200, PRIVATE);
  },
});

/**
 * Removes a poll from its topic: the author or a topic moderator, before the
 * first ballot - such as a poll held because its deadline passed while the
 * topic waited for review. A poll with ballots is closed or suppressed
 * instead, so no vote is dropped.
 */
export const deleteTopicPollRoute = buildRoute({
  route: {
    method: "delete",
    path: "/topics/{id}/poll",
    description: "Remove a topic's poll before its first ballot",
    request: { params: zodParams },
    responses: {
      204: { description: "The poll was removed" },
      401: errorResponse("Not signed in"),
      403: errorResponse("Not the author, and not a moderator"),
      404: errorResponse("No poll the viewer may see"),
      409: errorResponse("The poll has ballots"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { access, topic, user } = await authorizePollEdit(c, id);

    const removed = await c.get("db").transaction(async tx => {
      const current = await loadPoll(tx, id, true);
      if (!current) throw pollError(404, "not_found");
      if (current.historicalResults || (await hasBallots(tx, current.id)))
        throw pollError(409, "locked");
      await tx.delete(forum_polls).where(eq(forum_polls.id, current.id));
      await setContentSubmissionReview(tx, topicContent.definition, id, {
        poll: null,
      });

      return current;
    });

    await c.get("audit").record({
      action: "poll.removed",
      area: access.isAuthor ? undefined : "moderator",
      target: { id: removed.id, label: removed.question, type: "poll" },
    });
    await c.get("events").emit(forumPollRemovedEvent, {
      actorId: user.id,
      forumId: topic.forum,
      pollId: removed.id,
      topicId: id,
    });
    await afterPollChange(c, { descriptor: true, topicId: id });

    return c.body(null, 204);
  },
});

/**
 * Closes a poll: a poll moderator (`polls` → `can_manage`) in the
 * topic's forum, or the author when their roles allow closing their own
 * content. The totals become visible to every reader. Closing a closed poll
 * changes nothing.
 */
export const closeTopicPollRoute = buildRoute({
  route: {
    method: "post",
    path: "/topics/{id}/poll/close",
    description: "Close a topic's poll",
    request: { params: zodParams },
    responses: {
      200: json(zodForumPollState, "The closed poll"),
      401: errorResponse("Not signed in"),
      403: errorResponse("Not allowed to close this poll"),
      404: errorResponse("No poll the viewer may see"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { id } = c.req.valid("param");
    const { access, topic } = await loadVisiblePoll(c, id);
    const allowed =
      access.canModerate || (access.isAuthor && (await ownerMayClose(c)));
    if (!allowed) throw pollError(403, "not_allowed");

    const closed = await c.get("db").transaction(async tx => {
      const current = await loadPoll(tx, id, true);
      if (!current) throw pollError(404, "not_found");
      if (current.closedAt !== null) return null;
      const now = new Date();
      await tx
        .update(forum_polls)
        .set({
          // Past its deadline it already closed then; keep that instant.
          closedAt: isPollClosed(current, now)
            ? (current.closesAt ?? now)
            : now,
          closedById: user.id,
          updatedAt: now,
          version: current.version + 1,
        })
        .where(eq(forum_polls.id, current.id));

      return current;
    });

    if (closed) {
      await c.get("audit").record({
        action: "poll.closed",
        area: access.canModerate && !access.isAuthor ? "moderator" : undefined,
        target: { id: closed.id, label: closed.question, type: "poll" },
      });
      await c.get("events").emit(forumPollClosedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId: closed.id,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    }

    return c.json(await pollStateOf(c, id), 200, PRIVATE);
  },
});

/** Only a poll moderator can reopen a poll. Preserve all ballots and a future deadline. */
export const reopenTopicPollRoute = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path: "/topics/{id}/poll/reopen",
    description: "Reopen a closed poll in a forum you moderate",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({ expectedVersion: z.number().int().positive() }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodForumPollState, "The reopened poll"),
      401: errorResponse("Not signed in"),
      403: errorResponse("Not a poll moderator in this forum"),
      404: errorResponse("No poll the viewer may see"),
      409: errorResponse("The poll has changed or is on hold"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { id } = c.req.valid("param");
    const { expectedVersion } = c.req.valid("json");
    const { access, topic } = await loadVisiblePoll(c, id);
    if (!access.canModerate) throw pollError(403, "not_allowed");

    const reopened = await c.get("db").transaction(async tx => {
      const currentTopic = await loadPollTopic(tx, id, "share");
      if (currentTopic?.forum !== topic.forum)
        throw pollError(409, "version_conflict");
      const current = await loadPoll(tx, id, true);
      if (!current) throw pollError(404, "not_found");
      if (current.heldAt || current.version !== expectedVersion)
        throw pollError(409, "version_conflict");
      const now = new Date();
      if (!isPollClosed(current, now)) return null;
      await tx
        .update(forum_polls)
        .set({
          closesAt:
            current.closesAt && current.closesAt > now
              ? current.closesAt
              : null,
          closedAt: null,
          closedById: null,
          updatedAt: now,
          version: current.version + 1,
        })
        .where(eq(forum_polls.id, current.id));
      return current;
    });
    if (reopened) {
      await c.get("audit").record({
        action: "poll.reopened",
        area: "moderator",
        target: { id: reopened.id, label: reopened.question, type: "poll" },
      });
      await c.get("events").emit(forumPollUpdatedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId: reopened.id,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    }
    return c.json(await pollStateOf(c, id), 200, PRIVATE);
  },
});

/**
 * Hides a poll from readers, or shows it again, as a poll moderator in the
 * topic's forum. Ballots are kept; a suppressed poll takes none.
 */
export const suppressTopicPollRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/poll/suppress",
    description: "Hide a topic's poll from readers, or show it again",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({ suppressed: z.boolean() }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodForumPollState, "The poll after the change"),
      401: errorResponse("Not signed in"),
      403: errorResponse("Not a poll moderator in this forum"),
      404: errorResponse("No poll the viewer may see"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { id } = c.req.valid("param");
    const { suppressed } = c.req.valid("json");
    const { access, poll, topic } = await loadVisiblePoll(c, id);
    if (!access.canModerate) throw pollError(403, "not_allowed");

    const [changed] = await c
      .get("db")
      .update(forum_polls)
      .set({
        suppressedAt: suppressed ? new Date() : null,
        suppressedById: suppressed ? user.id : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(forum_polls.id, poll.id),
          suppressed
            ? isNull(forum_polls.suppressedAt)
            : isNotNull(forum_polls.suppressedAt),
        ),
      )
      .returning({ id: forum_polls.id });
    if (changed) {
      await c.get("audit").record({
        action: suppressed ? "poll.suppressed" : "poll.unsuppressed",
        area: "moderator",
        target: { id: poll.id, label: poll.question, type: "poll" },
      });
      await c.get("events").emit(forumPollSuppressedEvent, {
        actorId: user.id,
        forumId: topic.forum,
        pollId: poll.id,
        suppressed,
        topicId: id,
      });
      await afterPollChange(c, { descriptor: true, topicId: id });
    }

    return c.json(await pollStateOf(c, id), 200, PRIVATE);
  },
});

/** What the signed-in member's roles allow with polls; guests get nothing. */
export const pollGrantsRoute = buildRoute({
  route: {
    method: "get",
    path: "/polls/grants",
    description: "Whether the viewer's roles may start polls and vote in them",
    responses: {
      200: json(
        z.object({ canCreate: z.boolean(), canVote: z.boolean() }),
        "The viewer's poll grants",
      ),
    },
  },
  handler: async c => c.json(await resolvePollGrants(c), 200, PRIVATE),
});

export const pollRoutes = [
  pollGrantsRoute,
  createTopicWithPollRoute,
  topicPollRoute,
  topicPollViewerRoute,
  voteTopicPollRoute,
  updateTopicPollRoute,
  decideTopicPollProposalRoute,
  deleteTopicPollRoute,
  closeTopicPollRoute,
  reopenTopicPollRoute,
  suppressTopicPollRoute,
] as const;
