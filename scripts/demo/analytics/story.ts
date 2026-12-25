/**
 * Decides what happens in the showcase: who starts which thread, when the
 * answers come, what gets reported and when staff catch up. Pure: it works
 * with people and records by key, and the same stream gives the same story.
 *
 * Counted in days before now, on a timeline of `days`:
 * a first article is shared around (64%), reports pile up (40-17%), the
 * community brews the same coffee and everyone talks at once (19%), staff
 * catch up (15-4%), and a second article takes off (12%).
 */
import type { ShowcaseThread } from "../forum/showcase";
import type { DemoStream } from "../lib/random";
import type { DemoCalendar } from "./calendar";
import type { DemoPersona } from "./members";

import {
  BREW_ALONG_THREADS,
  REPORT_NOTES,
  RESOLUTION_NOTES,
  RUDE_REPLIES,
  SHOWCASE_THREADS,
  SPAM_THREADS,
} from "../forum/showcase";
import { allocate, DAY_MS, dayOf, HOUR_MS, MINUTE_MS } from "./calendar";

/** Where the story's turns are, as a share of the timeline before now. */
export const STORY = {
  backlogFalls: { from: 0.15, to: 0.04 },
  backlogRises: { from: 0.4, to: 0.17 },
  brewAlong: 0.19,
} as const;

export interface StoryPerson {
  joinedAt: Date;
  persona: DemoPersona;
  /** Days they open the site; writing something adds the day. */
  visits: Set<string>;
}

export interface StoryReaction {
  at: Date;
  person: StoryPerson;
  /** Between 0 and 1: which of the site's reactions. */
  pick: number;
}

export interface StoryPost {
  at: Date;
  author: StoryPerson;
  /** Staff hide it when they act on a report. */
  hiddenAt?: Date;
  reactions: StoryReaction[];
  text: string;
}

export interface StoryReply extends StoryPost {
  /** Index of the reply it answers. */
  re?: number;
}

export interface StoryTopic extends StoryPost {
  forum: string;
  replies: StoryReply[];
  solution?: { at: Date; reply: number };
  title: string;
}

export interface StoryReport {
  at: Date;
  /** When staff took it on, for one still in progress. */
  claimedAt?: Date;
  description: string;
  post: StoryPost;
  reason: string;
  /** Opened again after a first decision. */
  reopened?: { at: Date; firstResolvedAt: Date };
  reporter: StoryPerson;
  resolution?: {
    at: Date;
    note: string;
    type: "action_taken" | "duplicate" | "no_violation";
  };
}

export interface StoryCast {
  /** People who opened the site on `day` and had joined by `at`. */
  around: (at: Date, except?: ReadonlySet<StoryPerson>) => StoryPerson[];
}

const WRITES: Record<DemoPersona, number> = {
  casual: 1,
  churned: 0.8,
  contributor: 9,
  regular: 3.5,
  visitor: 0.4,
};
const READS_ALONG: Record<DemoPersona, number> = {
  casual: 2,
  churned: 1,
  contributor: 3,
  regular: 3,
  visitor: 0.5,
};

export const storyCast = (people: readonly StoryPerson[]): StoryCast => ({
  around: (at, except) => {
    const joined = people.filter(
      person =>
        person.joinedAt.getTime() + 20 * MINUTE_MS < at.getTime() &&
        !except?.has(person),
    );
    const day = dayOf(at);
    const here = joined.filter(person => person.visits.has(day));

    // On a very quiet day somebody drops by who would not have.
    return here.length > 0
      ? here
      : joined.filter(({ persona }) => persona === "regular");
  },
});

const fill = (
  text: string,
  slots: Readonly<Record<string, string>>,
): string => {
  const filled = text.replace(
    /\{(\w+)\}/g,
    (whole, key: string) => slots[key] ?? whole,
  );

  // A sentence may start with a slot written in lowercase.
  return filled.charAt(0).toUpperCase() + filled.slice(1);
};

/** Nobody answers at night: 1-6 UTC moves to the morning. */
const awake = (at: Date, stream: DemoStream): Date => {
  const hour = at.getUTCHours();

  return hour >= 1 && hour < 6
    ? new Date(at.getTime() + stream.between(5, 7) * HOUR_MS)
    : at;
};

const daytime = (day: string, stream: DemoStream): Date =>
  new Date(
    Date.parse(`${day}T00:00:00.000Z`) + stream.between(6.5, 21.5) * HOUR_MS,
  );

/** Members other than the author react within a day or so. */
export const planReactions = ({
  at,
  author,
  cast,
  count,
  now,
  stream,
}: {
  at: Date;
  author: null | StoryPerson;
  cast: StoryCast;
  count: number;
  now: Date;
  stream: DemoStream;
}): StoryReaction[] => {
  const reacted = new Set<StoryPerson>(author ? [author] : []);
  const reactions: StoryReaction[] = [];
  for (let index = 0; index < count; index++) {
    const when = awake(
      new Date(at.getTime() + stream.around(5, 1.1) * HOUR_MS),
      stream,
    );
    const person = stream.pickWeighted(
      cast.around(when, reacted),
      ({ persona }) => READS_ALONG[persona],
    );
    const pick = stream.next();
    if (!person || when >= now) continue;
    reacted.add(person);
    person.visits.add(dayOf(when));
    reactions.push({ at: when, person, pick });
  }

  return reactions;
};

/** How long the first answer takes, in hours; `null` when nobody answers. */
const firstReplyHours = (
  stream: DemoStream,
  { crowded, progress }: { crowded: boolean; progress: number },
): null | number => {
  const drawn = stream.next();
  // When everyone starts a thread at once, answers lag behind.
  if (crowded) return drawn < 0.1 ? null : stream.around(9, 0.8);
  // Helpers get a little quicker as there are more of them.
  const pace = 1.35 - 0.6 * progress;
  if (drawn < 0.4) return stream.around(0.4, 0.8) * pace;
  if (drawn < 0.72) return stream.around(3, 0.6) * pace;
  if (drawn < 0.88) return stream.around(30, 0.5) * pace;

  return null;
};

const planThread = ({
  at,
  calendar,
  cast,
  crowded,
  hub = false,
  now,
  slots,
  stream,
  thread,
}: {
  at: Date;
  calendar: DemoCalendar;
  cast: StoryCast;
  crowded: boolean;
  hub?: boolean;
  now: Date;
  slots: Readonly<Record<string, string>>;
  stream: DemoStream;
  thread: ShowcaseThread;
}): null | StoryTopic => {
  const author = stream.pickWeighted(
    cast.around(at),
    ({ persona }) => WRITES[persona],
  );
  if (!author) return null;
  author.visits.add(dayOf(at));

  const replies: StoryReply[] = [];
  let previous = at;
  let solution: StoryTopic["solution"];
  const first = hub
    ? stream.between(0.4, 1.2)
    : firstReplyHours(stream, {
        crowded,
        progress: calendar.progress(dayOf(at)),
      });
  if (first !== null) {
    const solved = thread.answer !== undefined && stream.chance(0.82);
    const wanted = hub
      ? thread.replies.length
      : Math.max(1, Math.round(stream.around(2.7, 0.5)));
    const chosen = stream
      .shuffle(thread.replies.map((_, index) => index))
      .filter(index => index !== thread.answer)
      .slice(0, solved ? Math.max(0, wanted - 1) : wanted)
      .concat(solved && thread.answer !== undefined ? [thread.answer] : []);
    // The first post of a thread sets the tone, whichever it is.
    const order = hub ? chosen.sort((a, b) => a - b) : stream.shuffle(chosen);
    const written = new Set<StoryPerson>([author]);
    for (const [position, index] of order.entries()) {
      const gap =
        position === 0
          ? first
          : hub
            ? stream.around(3.4, 0.8)
            : stream.around(crowded ? 8 : 4, 1);
      const quick = position === 0 && first < 1;
      const when = quick
        ? new Date(previous.getTime() + gap * HOUR_MS)
        : awake(new Date(previous.getTime() + gap * HOUR_MS), stream);
      const text = thread.replies[index];
      // Never dated in the future: the answer has not come yet.
      if (when.getTime() > now.getTime() - 5 * MINUTE_MS || !text) break;
      const helper = stream.pickWeighted(
        cast.around(when, written),
        ({ persona }) => WRITES[persona],
      );
      if (!helper) continue;
      written.add(helper);
      helper.visits.add(dayOf(when));
      const reply: StoryReply = {
        at: when,
        author: helper,
        reactions: [],
        text: fill(text, slots),
      };
      if (position > 1 && stream.chance(0.3)) {
        reply.re = Math.floor(stream.next() * replies.length);
      }
      replies.push(reply);
      previous = when;

      if (solved && index === thread.answer) {
        const answer = replies.length - 1;
        const tried = awake(
          new Date(when.getTime() + stream.around(9, 0.9) * HOUR_MS),
          stream,
        );
        if (tried.getTime() < now.getTime() - 5 * MINUTE_MS) {
          solution = { at: tried, reply: answer };
          author.visits.add(dayOf(tried));
          if (thread.thanks) {
            replies.push({
              // Marks the answer first, then says so.
              at: new Date(tried.getTime() + MINUTE_MS),
              author,
              re: answer,
              reactions: [],
              text: fill(thread.thanks, slots),
            });
            previous = new Date(tried.getTime() + MINUTE_MS);
          }
        }
      }
    }
  }

  const react = (post: StoryPost, count: number) =>
    planReactions({
      at: post.at,
      author: post.author,
      cast,
      count,
      now,
      stream,
    });

  return {
    at,
    author,
    forum: thread.forum,
    reactions: react(
      { at, author, reactions: [], text: "" },
      hub ? 22 : Math.floor(stream.around(1.6, 0.8)),
    ),
    replies: replies.map((reply, index) => ({
      ...reply,
      reactions: react(
        reply,
        Math.floor(stream.around(solution?.reply === index ? 3 : 0.9, 0.7)),
      ),
    })),
    ...(solution ? { solution } : {}),
    text: fill(thread.text, slots),
    title: fill(thread.title, slots),
  };
};

/** The everyday threads, the brew-along week and the spam, oldest first. */
export const planTopics = ({
  calendar,
  cast,
  days,
  now,
  stream,
}: {
  calendar: DemoCalendar;
  cast: StoryCast;
  days: number;
  now: Date;
  stream: DemoStream;
}): { spam: StoryTopic[]; topics: StoryTopic[] } => {
  const pool = stream.shuffle(
    SHOWCASE_THREADS.flatMap(thread =>
      thread.variants.map(slots => ({ slots, thread })),
    ),
  );
  const count = Math.min(pool.length, Math.round(days * 0.84));
  const perDay = allocate(
    count,
    calendar.days.map(day =>
      // Nobody is there yet to write on the first day.
      day === calendar.start
        ? 0
        : (0.7 + 0.9 * calendar.progress(day)) *
          calendar.busy(day) *
          calendar.elapsed(day) *
          stream.between(0.3, 1.7),
    ),
  );
  const everyday = calendar.days.flatMap((day, index) =>
    Array.from({ length: perDay[index] ?? 0 }, () => {
      const at = daytime(day, stream);

      return at.getTime() < now.getTime() - 10 * MINUTE_MS
        ? at
        : new Date(now.getTime() - stream.between(0.3, 4) * HOUR_MS);
    }),
  );

  const topics: (null | StoryTopic)[] = everyday.map((at, index) => {
    const { slots, thread } = pool[index] as (typeof pool)[number];

    return planThread({
      at,
      calendar,
      cast,
      crowded: false,
      now,
      slots,
      stream: stream.fork(`thread-${String(index)}`),
      thread,
    });
  });

  // The brew-along: its own thread first, then questions for days, most of
  // them on the second and third, and the results a week later.
  const opens = now.getTime() - STORY.brewAlong * days * DAY_MS;
  for (const [index, thread] of BREW_ALONG_THREADS.entries()) {
    const last = index === BREW_ALONG_THREADS.length - 1;
    const part = stream.fork(`brew-along-${String(index)}`);
    const offset =
      index === 0 ? 0 : last ? 6.4 : 0.3 + part.between(0, 1) ** 0.8 * 3;
    const at = awake(new Date(opens + offset * DAY_MS), part);
    if (at.getTime() > now.getTime() - HOUR_MS) continue;
    topics.push(
      planThread({
        at,
        calendar,
        cast,
        crowded: index > 0 && !last,
        hub: index === 0,
        now,
        slots: {},
        stream: part,
        thread,
      }),
    );
  }

  const spamCount = Math.min(
    SPAM_THREADS.length,
    Math.max(1, Math.round(days / 17)),
  );
  const spam = SPAM_THREADS.slice(0, spamCount).flatMap((thread, index) => {
    const part = stream.fork(`spam-${String(index)}`);
    const at = daytime(
      dayOf(
        new Date(
          now.getTime() -
            ((index + part.between(0.3, 0.8)) / spamCount) *
              0.9 *
              days *
              DAY_MS,
        ),
      ),
      part,
    );
    // Whoever came by once is as good a spammer as any.
    const author = part.pickWeighted(cast.around(at), ({ persona }) =>
      persona === "visitor" ? 20 : persona === "churned" ? 4 : 0,
    );
    if (!author || at.getTime() > now.getTime() - 6 * HOUR_MS) return [];
    author.visits.add(dayOf(at));

    return [
      { ...thread, at, author, forum: "offtopic", reactions: [], replies: [] },
    ];
  });

  const byTime = (a: StoryTopic, b: StoryTopic) =>
    a.at.getTime() - b.at.getTime();

  return {
    spam: spam.sort(byTime),
    topics: topics
      .filter((topic): topic is StoryTopic => topic !== null)
      .sort(byTime),
  };
};

/** Puts a few replies over the line into ordinary threads, last in each. */
export const addRudeReplies = ({
  cast,
  now,
  stream,
  topics,
}: {
  cast: StoryCast;
  now: Date;
  stream: DemoStream;
  topics: readonly StoryTopic[];
}): StoryReply[] => {
  const threads = stream
    .shuffle(topics.filter(topic => topic.replies.length > 0))
    .slice(0, Math.min(RUDE_REPLIES.length, Math.floor(topics.length / 6)));

  return threads.flatMap((topic, index) => {
    const lastAt = Math.max(...topic.replies.map(reply => reply.at.getTime()));
    const at = new Date(lastAt + stream.between(0.5, 6) * HOUR_MS);
    const author = stream.pickWeighted(
      cast.around(at, new Set([topic.author])),
      ({ persona }) => (persona === "contributor" ? 0.2 : 1),
    );
    const text = RUDE_REPLIES[index];
    if (!author || !text || at.getTime() > now.getTime() - HOUR_MS) return [];
    author.visits.add(dayOf(at));
    const reply: StoryReply = { at, author, reactions: [], text };
    topic.replies.push(reply);

    return [reply];
  });
};

/**
 * Reports about `offenders` (spam and rude replies, which staff hide) and
 * about ordinary posts (mostly nothing wrong). In the middle of the timeline
 * more come in than staff get to; later they work through the pile. A few are
 * still open now, some of them old.
 */
export const planReports = ({
  calendar,
  cast,
  days,
  now,
  offenders,
  posts,
  stream,
}: {
  calendar: DemoCalendar;
  cast: StoryCast;
  days: number;
  now: Date;
  offenders: readonly { post: StoryPost; reason: string }[];
  posts: readonly StoryPost[];
  stream: DemoStream;
}): StoryReport[] => {
  const ago = (at: Date) => (now.getTime() - at.getTime()) / DAY_MS / days;
  const { backlogFalls, backlogRises } = STORY;
  const reports: StoryReport[] = [];
  const perPost = new Map<StoryPost, Set<StoryPerson>>();

  const file = (post: StoryPost, at: Date, reason: string) => {
    if (at.getTime() > now.getTime() - 10 * MINUTE_MS) return;
    const involved = perPost.get(post) ?? new Set([post.author]);
    const reporter = stream.pickWeighted(
      cast.around(at, involved),
      ({ persona }) => READS_ALONG[persona],
    );
    if (!reporter) return;
    involved.add(reporter);
    perPost.set(post, involved);
    reporter.visits.add(dayOf(at));
    reports.push({
      at,
      description: stream.pick(
        REPORT_NOTES[reason] ?? REPORT_NOTES.other ?? [""],
      ),
      post,
      reason,
      reporter,
    });
  };

  for (const { post, reason } of offenders) {
    let at = post.at;
    for (let left = 1 + Math.floor(stream.between(0, 2.4)); left > 0; left--) {
      at = new Date(at.getTime() + stream.around(1.2, 0.7) * HOUR_MS);
      file(post, at, reason);
    }
  }

  const perDay = allocate(
    Math.round(days * 0.5),
    calendar.days.map(day => {
      const share = 1 - calendar.progress(day);
      const busyWeeks = share < backlogRises.from && share > backlogRises.to;

      return day === calendar.start
        ? 0
        : (busyWeeks ? 2.8 : 0.8) *
            calendar.busy(day) *
            calendar.elapsed(day) *
            stream.between(0.4, 1.6);
    }),
  );
  for (const [index, day] of calendar.days.entries()) {
    for (let nth = 0; nth < (perDay[index] ?? 0); nth++) {
      const at = daytime(day, stream);
      const post = stream.pickWeighted(posts, candidate => {
        const age = (at.getTime() - candidate.at.getTime()) / HOUR_MS;

        return age < 0.3 || perPost.has(candidate) ? 0 : Math.exp(-age / 60);
      });
      const reason = stream.pick([
        "abusive",
        "rule_violation",
        "rule_violation",
        "other",
        "spam",
      ]);
      if (post) file(post, at, reason);
    }
  }
  reports.sort((a, b) => a.at.getTime() - b.at.getTime());

  // Staff. Reports about one post are decided together, by its first one.
  const offending = new Set(offenders.map(({ post }) => post));
  const leaveOpen = (report: StoryReport) => {
    const claimedAt = new Date(
      report.at.getTime() + stream.around(5, 0.8) * HOUR_MS,
    );
    if (stream.chance(0.4) && claimedAt < now) report.claimedAt = claimedAt;
  };
  for (const [post, group] of Map.groupBy(reports, report => report.post)) {
    const [first, ...others] = group;
    if (!first) continue;
    const offender = offending.has(post);
    const spam = offender && first.reason === "spam";
    const share = ago(first.at);
    const swamped = share < backlogRises.from && share > backlogFalls.from;
    let at = new Date(
      first.at.getTime() +
        (spam
          ? stream.around(2.5, 0.7)
          : swamped && stream.chance(0.2)
            ? stream.around(90, 0.4)
            : stream.around(9, 0.9)) *
          HOUR_MS,
    );
    if (swamped && !spam && stream.chance(0.78)) {
      const later = new Date(
        now.getTime() -
          stream.between(backlogFalls.to, backlogFalls.from) * days * DAY_MS,
      );
      if (later > at) at = later;
    }
    at = awake(at, stream);
    // Some are never closed: the hard ones, and the newest.
    const left =
      !spam && stream.chance(share < 0.04 ? 0.6 : swamped ? 0.07 : 0.04);
    if (left || at.getTime() > now.getTime() - HOUR_MS) {
      for (const report of group) leaveOpen(report);
      continue;
    }
    const type = offender ? "action_taken" : "no_violation";
    first.resolution = {
      at,
      note: stream.pick(RESOLUTION_NOTES[type] ?? [""]),
      type,
    };
    if (offender) post.hiddenAt = at;
    for (const [index, report] of others.entries()) {
      report.resolution = {
        at: new Date(at.getTime() + (index + 1) * 2 * MINUTE_MS),
        note: stream.pick(RESOLUTION_NOTES.duplicate ?? [""]),
        type: "duplicate",
      };
    }
  }

  // Two decisions are looked at again: one is closed for good, one is not.
  const decided = reports.filter(
    ({ at, resolution }) =>
      resolution?.type === "no_violation" &&
      resolution.at.getTime() < now.getTime() - 4 * DAY_MS &&
      at < resolution.at,
  );
  for (const [index, report] of stream.shuffle(decided).slice(0, 2).entries()) {
    const first = report.resolution;
    if (!first) continue;
    const reopenedAt = new Date(
      first.at.getTime() + stream.between(10, 30) * HOUR_MS,
    );
    report.reopened = { at: reopenedAt, firstResolvedAt: first.at };
    report.resolution =
      index === 0
        ? {
            ...first,
            at: new Date(
              reopenedAt.getTime() + stream.between(5, 40) * HOUR_MS,
            ),
          }
        : undefined;
  }

  // Nobody can report a post that is hidden already.
  return reports.filter(
    ({ at, post }) => !post.hiddenAt || at.getTime() < post.hiddenAt.getTime(),
  );
};
