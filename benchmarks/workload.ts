import { check, fail, sleep } from "k6";
import exec from "k6/execution";
import http from "k6/http";
import { Counter, Rate, Trend } from "k6/metrics";
import ws from "k6/ws";

const origin = "http://app:3000";
const core = "/api/@vitnode/core";
const name = __ENV.PLAN;
const peak = Number(__ENV.PEAK);
const fixture = JSON.parse(open("/results/fixture.json"));
const invalid = new Rate("invalid_response");
const limited = new Counter("rate_limited");
const errors = new Counter("server_errors");
const api = new Trend("api_ms", true);
const ssr = new Trend("ssr_ms", true);
const reconnects = new Counter("ws_early_close");
const pong = new Rate("ws_pong");
const mix = {
  forum: 30,
  topic: 25,
  blog: 15,
  profile: 10,
  search: 8,
  login: 4,
  comment: 3,
  reaction: 3,
  notifications: 2,
};
const operations = Object.keys(mix) as (keyof typeof mix)[];
const timings = Object.fromEntries(
  operations.map(key => [key, new Trend(key + "_ms", true)]),
);
const pick = <T>(items: T[]): T =>
  items[Math.floor(Math.random() * items.length)];
function choose() {
  let roll = Math.random() * 100;
  for (const key of operations) {
    roll -= mix[key];
    if (roll < 0) return key;
  }
  return "forum";
}

const stage = (target: number, duration: string) => ({ target, duration });
const ramp = peak >= 500 ? 120 : 30;
const stages = {
  smoke: [stage(5, "15s"), stage(5, "15s")],
  warmup: [stage(5, "30s")],
  load: [stage(peak, ramp + "s"), stage(peak, "5m")],
  stress: [50, 100, 250, 500, 750, 1000].flatMap(n => [
    stage(n, "1m"),
    stage(n, "2m"),
  ]),
  spike: [
    stage(10, "30s"),
    stage(500, "10s"),
    stage(500, "1m"),
    stage(10, "10s"),
    stage(10, "2m"),
  ],
  soak: [stage(100, "2m"), stage(100, "2h")],
  recovery: [
    stage(50, "1m"),
    stage(500, "1m"),
    stage(500, "2m"),
    stage(5, "30s"),
    stage(5, "5m"),
  ],
  handshake: [stage(2, "15s")],
  ws: [stage(peak, ramp + "s"), stage(peak, "5m")],
};
if (
  !Object.prototype.hasOwnProperty.call(stages, name) ||
  ![5, 50, 100, 500, 1000].includes(peak)
)
  throw new Error("Unknown lab plan");
const safety = {
  threshold: "rate<0.05",
  abortOnFail: true,
  delayAbortEval: "20s",
};
const slo = name === "load" || name === "soak" || name === "recovery";
export const options = {
  scenarios: {
    community: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: stages[name],
      gracefulRampDown: "10s",
      gracefulStop: "12s",
    },
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  systemTags: [
    "method",
    "status",
    "name",
    "scenario",
    "expected_response",
    "error_code",
  ],
  thresholds:
    name === "ws" || name === "handshake"
      ? {
          checks: ["rate>0.99"],
          ws_sessions: ["count>0"],
          ws_pong: ["rate>0.99"],
          ws_early_close: ["count==0"],
        }
      : {
          invalid_response: [
            safety,
            name === "smoke" ? "rate==0" : "rate<0.01",
          ],
          http_req_failed: ["rate<0.01"],
          iterations: [name === "smoke" ? "count>=9" : "count>0"],
          ...(slo
            ? {
                "api_ms{window:steady}": ["med<50", "p(95)<200", "p(99)<500"],
                "ssr_ms{window:steady}": ["p(95)<500", "p(99)<1000"],
                "invalid_response{window:steady}": ["rate<0.01"],
              }
            : {}),
        },
};
type Session = {
  cookies: Record<string, string[]>;
  profile: string;
};
const headers = { Origin: origin, "Content-Type": "application/json" };
function call(
  key: keyof typeof mix,
  path: string,
  method = "GET",
  body?: unknown,
  expected = 200,
) {
  const page = key === "forum" || key === "topic" || key === "blog";
  const elapsed = (Date.now() - exec.scenario.startTime) / 1000;
  const steady =
    elapsed >= (name === "recovery" ? 270 : name === "soak" ? 120 : ramp);
  const tags = { name: key, window: steady ? "steady" : "ramp" };
  const response = http.request(
    method,
    origin + path,
    body ? JSON.stringify(body) : null,
    {
      headers,
      tags,
      redirects: 0,
      timeout: "8s",
      responseCallback: http.expectedStatuses(expected),
    },
  );
  const valid = check(
    response,
    {
      [key + " response"]: r =>
        r.status === expected &&
        (expected === 204 ||
          (r.headers["Content-Type"] || "").includes(
            page ? "text/html" : "json",
          )) &&
        (key !== "login" || !!r.cookies.vitnode_auth?.length),
    },
    tags,
  );
  if (!valid && name === "smoke")
    console.error(
      key + " returned " + response.status + " (expected " + expected + ")",
    );
  invalid.add(!valid, tags);
  limited.add(response.status === 429 ? 1 : 0);
  errors.add(response.status >= 500 ? 1 : 0);
  timings[key].add(response.timings.duration, tags);
  (page ? ssr : api).add(response.timings.duration, tags);
  return response;
}
function login(member: string) {
  return call(
    "login",
    core + "/users/sign_in",
    "POST",
    { email: member + "@example.com", password: "LabReader123!" },
    201,
  );
}
export function setup() {
  const sessions: Session[] = [];
  if (name === "ws" || name === "handshake") return sessions;
  for (const member of fixture.members.slice(0, 4)) {
    http.cookieJar().clear(origin);
    const r = http.post(
      origin + core + "/users/sign_in",
      JSON.stringify({
        email: member + "@example.com",
        password: "LabReader123!",
      }),
      {
        headers,
        redirects: 0,
        timeout: "8s",
        tags: { name: "bootstrap" },
      },
    );
    if (r.status !== 201) fail("Fixture sign-in failed, HTTP " + r.status);
    const session = http.get(origin + core + "/users/session", {
      headers,
      redirects: 0,
      timeout: "8s",
      tags: { name: "session" },
    });
    const code = session.json("user.nameCode");
    if (!code) fail("Expected an authenticated fixture member");
    sessions.push({
      cookies: http.cookieJar().cookiesForURL(origin + "/"),
      profile: encodeURIComponent(String(code)),
    });
  }
  return sessions;
}
function socket() {
  let closing = false;
  let received = false;
  const r = ws.connect(
    "ws://app:3000/api/ws",
    { headers: { Origin: origin }, tags: { name: "ws" } },
    client => {
      client.on("open", () => client.ping());
      client.on("pong", () => {
        received = true;
      });
      client.on("close", () => reconnects.add(closing ? 0 : 1));
      client.setTimeout(() => {
        closing = true;
        client.close();
      }, 8000);
    },
  );
  check(r, { "ws upgrade": res => res?.status === 101 });
  pong.add(received);
}
export default function (sessions: Session[]) {
  if (name === "ws" || name === "handshake") {
    socket();
    sleep(1);
    return;
  }
  const index = exec.scenario.iterationInTest;
  const key =
    name === "smoke" ? operations[index % operations.length] : choose();
  const topic = pick<{ id: number; slug: string }>(fixture.topics);
  const session = pick(sessions);
  const jar = http.cookieJar();
  if (["notifications", "comment", "reaction"].includes(key)) {
    // Restore the device cookie together with the member's session.
    for (const [key, values] of Object.entries(session.cookies)) {
      jar.set(origin + "/", key, values[0], { path: "/" });
    }
  }
  switch (key) {
    case "forum":
      call(key, "/forum");
      break;
    case "topic":
      call(key, "/forum/topics/" + encodeURIComponent(topic.slug));
      break;
    case "blog":
      call(key, "/blog");
      break;
    case "profile":
      call(key, core + "/users/profile/" + session.profile);
      break;
    case "search":
      call(key, core + "/search?search=community&first=10");
      break;
    case "login":
      login(fixture.members[4 + (index % 4)]);
      break;
    case "notifications":
      call(key, core + "/notifications");
      break;
    case "reaction":
      call(key, core + "/reactions", "PUT", {
        id: String(topic.id),
        pluginId: "@vitnode/forum",
        reaction: "like",
        type: "forum.topic",
      });
      break;
    case "comment":
      call(
        key,
        "/api/@vitnode/forum/content/comments",
        "POST",
        {
          values: {
            topic: topic.id,
            parent: null,
            body: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text:
                        "Feedback on this release from the benchmark community " +
                        index,
                    },
                  ],
                },
              ],
            },
          },
        },
        201,
      );
      break;
  }
  sleep(3 + Math.random() * 5);
}
export function handleSummary(data) {
  return {
    ["/results/" + __ENV.LABEL + ".json"]: JSON.stringify(data.metrics),
    stdout:
      JSON.stringify({
        name,
        peak,
        checks: data.metrics.checks?.values,
        api: data.metrics.api_ms?.values,
        ssr: data.metrics.ssr_ms?.values,
      }) + "\n",
  };
}
