const capabilitiesById = {
  access: {
    api: "defineContentContainer({ access })",
    guide: "content-engine/access",
    use: "Restrict lesson containers in AdminCP. Enforce individual enrollment separately.",
  },
  approvals: {
    api: "defineContentContainer, field.container, policies",
    guide: "content-engine/approvals",
    use: 'For review, file member posts in a container with publish: "approve". Check approval?.status separately from draft status.',
  },
  availability: {
    guide: "ui/date-range-picker",
    ui: "AutoFormDateRangePicker",
    use: "Collect local start and end dates. Validate availability again on the server.",
  },
  content: {
    api: "defineContentType, createContentModel, buildContentAdminModule",
    guide: "content-engine/generate",
    use: "Generate a model, staff permissions and AdminCP forms for managed records.",
  },
  forum: {
    guide: "dev/plugins/forum",
    use: "Check @vitnode/forum for public discussions before building custom topics and replies.",
  },
  payments: {
    api: 'c.get("payments").createCheckout',
    guide: "dev/payments/plugin",
    use: "For paid access, configure a provider and verify payment success on the server before granting access.",
  },
  permissions: {
    api: "defineStaffPermissions, adminStaffPermission",
    guide: "dev/plugins/api/admin-routes",
    use: "Check an AdminCP session and staff permission on admin routes.",
  },
  publicApi: {
    api: "buildContentPublicModule, fetcher",
    guide: "content-engine/public-api",
    ui: "defineContentList, contentListQueryOptions",
    use: "Enable publication, expose one slug and only public fields. Read content/{publicApi.path} with the typed fetcher.",
  },
  publicWrite: {
    api: "publicWrite.ownership, publicWrite.create, publicWrite.update",
    guide: "content-engine/public-write",
    ui: "AutoForm, useContentPublicWrite, useContentPermissions",
    use: "On a non-localized public type, set a field.user() owner from the session. Allowlist writable fields and enable editorial for version checks.",
  },
  reactions: {
    api: "contentTarget",
    guide: "content-engine/reactions",
    ui: "ReactionBar",
    use: "Set reactions: true on a public type to reuse core reactions and reputation.",
  },
  relations: {
    api: "field.relation, createContentModel",
    guide: "content-engine/relations",
    use: "Link each lesson to its course and map the target in references.",
  },
  reports: {
    api: "reports: true",
    guide: "content-engine/reports",
    ui: "useContentPermissions, ReportButton",
    use: "Check canReport on public records and route reports to ModCP.",
  },
  routes: {
    api: "buildModule, buildRoute, fetcher",
    guide: "dev/plugins/api/routes",
    ui: "AutoForm",
    use: "Check member identity and access in each typed route handler.",
  },
  threads: {
    api: "thread.root, thread.parent",
    guide: "content-engine/threads",
    ui: "useContentComments, ContentComments",
    use: "Give comments a separate public type with member writes, a required root relation and a nullable parent relation to itself.",
  },
};

type Capability = keyof typeof capabilitiesById;

interface Recipe {
  aliases: string[];
  capabilities: Capability[];
  example: string;
  feature: string;
  pluginOwns: string;
}

const discussions: Capability[] = [
  "content",
  "publicApi",
  "publicWrite",
  "approvals",
  "reports",
  "threads",
  "reactions",
];

const support: Recipe = {
  aliases: ["ticket", "tickets", "helpdesk", "help desk", "support desk"],
  capabilities: ["routes", "permissions"],
  example: "vitnode g module tickets --dry-run",
  feature: "support",
  pluginOwns:
    "Check @vitnode/api/lib/member-workflows for createSupport. Keep tickets private and verify staff access.",
};

const recipes: Recipe[] = [
  support,
  {
    aliases: [
      "booking",
      "bookings",
      "reservation",
      "reservations",
      "appointment",
      "appointments",
    ],
    capabilities: ["routes", "availability", "permissions", "payments"],
    example: "vitnode g module bookings --dry-run",
    feature: "bookings",
    pluginOwns:
      "Check @vitnode/api/lib/member-workflows for createBookings. Verify staff access and reserve capacity atomically.",
  },
  {
    aliases: ["course", "courses", "lesson", "lessons", "lms", "e learning"],
    capabilities: ["content", "relations", "access", "routes", "payments"],
    example:
      "vitnode g resource courses --kind content --fields title:text,body:richText --dry-run",
    feature: "courses",
    pluginOwns:
      "Check @vitnode/api/lib/member-workflows for createCourses. Verify enrollment before returning lesson material.",
  },
  {
    aliases: [
      "classified",
      "classifieds",
      "listing",
      "listings",
      "marketplace",
      "job board",
      "ads",
    ],
    capabilities: discussions,
    example:
      "vitnode g resource listings --kind content --fields title:text,body:richText --dry-run",
    feature: "listings",
    pluginOwns:
      "Model price, expiry and seller contact visibility. Decide which listings need review.",
  },
  {
    aliases: [
      "forum",
      "community",
      "social",
      "discussion",
      "discussions",
      "feed",
      "posts",
      "reactions",
      "comments",
      "threads",
      "publicwrite",
      "approvals",
    ],
    capabilities: ["forum", ...discussions],
    example:
      "vitnode g resource posts --kind content --fields title:text,body:richText --dry-run",
    feature: "social",
    pluginOwns: "Define post ranking and audience rules for a custom feed.",
  },
];

const fallback: Recipe = {
  aliases: [],
  capabilities: ["routes", "permissions"],
  example: "vitnode g module notes --dry-run",
  feature: "custom",
  pluginOwns:
    "No specific recipe matched. Check existing plugins and define your data and access rules.",
};

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const matches = (name: string, aliases: string[]) =>
  aliases.some(alias => ` ${name} `.includes(` ${alias} `));

/** Match whole terms only. Never copy free text into output or commands. */
export const featureContext = (
  query: string,
  plugins: string[],
  flags: string[] = [],
) => {
  const name = normalize(query);
  const recipe =
    recipes.find(item => matches(name, item.aliases)) ??
    (matches(name, ["support"]) ? support : fallback);
  const { aliases, capabilities, example, feature, pluginOwns } = recipe;
  const terms = feature === "custom" ? [] : [...aliases, feature];

  let preview = example;
  const service =
    feature === "support" || feature === "bookings" || feature === "courses";
  if (service) preview = "vitnode generate --from app.yaml --summary";
  if (feature === "listings" || feature === "social") {
    const required = ["--ownership", "--pages", "--tests"];
    if (feature === "listings") required.push("--approval", "--search");
    else required.push("--comments", "--reactions");
    if (required.every(flag => flags.includes(flag))) {
      preview =
        feature === "listings"
          ? "vitnode g resource listings --kind content --fields title:text,price:number,body:richText --ownership --approval --search title --pages crud --tests --dry-run"
          : "vitnode g resource posts --kind content --fields title:text,body:richText --pages feed --tests --dry-run";
    }
  }

  return {
    capabilities: capabilities.map(id => {
      const { guide, ...details } = capabilitiesById[id];

      return { id, ...details, docs: `https://vitnode.com/docs/${guide}` };
    }),
    example: preview,
    feature,
    pluginOwns: service
      ? `app.yaml needs name and presets: [${feature}]. ${pluginOwns}`
      : pluginOwns,
    plugins: {
      candidates: plugins.filter(id => {
        const base = normalize(id.split("/").at(-1) ?? "");

        if (base === "") return false;

        return matches(base, terms) || matches(name, [base]);
      }),
      checked: plugins.length,
    },
  };
};
