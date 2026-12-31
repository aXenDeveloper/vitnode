import { Client } from "../scripts/demo/lib/client";

const base = new URL("http://app:3000");
const core = "/api/@vitnode/core";
const forum = "/api/@vitnode/forum";
const blog = "/api/@vitnode/blog/admin/content";
const post = (body?: unknown) => ({ method: "POST", body });
const credentials = { email: "owner@example.com", password: "LabOwner123!" };
const owner = await new Client(base, "owner").send<{ id: number }>(
  core + "/users/sign_up",
  post({ ...credentials, name: "LabOwner" }),
);
const admin = new Client(base, "admin");
await admin.send(
  core + "/users/sign_in",
  post({ ...credentials, isAdmin: true }),
);
const members: string[] = [];
for (let index = 0; index < 8; index++) {
  const name = "Reader" + index;
  const { id } = await admin.send<{ id: number }>(
    core + "/admin/users/create",
    post({
      email: name.toLowerCase() + "@example.com",
      name,
      password: "LabReader123!",
    }),
  );
  await admin.send(core + "/admin/users/" + id + "/verify-email", post());
  members.push(name.toLowerCase());
}
const color = "hsl(215, 81%, 52%)";
const section = (name: string, parentId: number | null) =>
  admin.send<{ id: number }>(
    forum + "/admin/content/forum_forums",
    post({
      name,
      parentId,
      metadata: {
        color,
        description: "Benchmark discussions",
        icon: "emoji:🏠",
      },
    }),
  );
const parent = await section("Community", null);
const board = await section("Discussions", parent.id);
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const author = new Client(base, "author");
await author.send(core + "/users/sign_in", post(credentials));
const topics = [];
for (let index = 1; index <= 16; index++) {
  const title = "Community discussion number " + index;
  const { id } = await author.send<{ id: number }>(
    forum + "/content/topics",
    post({
      values: {
        title,
        forum: board.id,
        tags: [],
        body: doc(
          title + ". Discuss the community release and share your feedback.",
        ),
      },
    }),
  );
  const { slug } = await author.send<{ slug: string }>(
    forum + "/forum/topics/" + id + "/slug",
  );
  topics.push({ id, slug });
}
const category = await admin.send<{ id: number }>(
  blog + "/categories/localized",
  post({
    translations: [{ locale: "en", values: { name: "News" } }],
    values: { color },
  }),
);
for (let index = 1; index <= 4; index++) {
  const title = "Community release " + index;
  const article = await admin.send<{ id: number }>(
    blog + "/posts/localized",
    post({
      translations: [
        {
          locale: "en",
          values: {
            title,
            content: doc(title + " includes improvements for members."),
            coverImageAlt: null,
          },
        },
      ],
      values: { authorId: [owner.id], categoryId: [category.id] },
    }),
  );
  await admin.send(blog + "/posts/" + article.id + "/publish", post());
}
await Bun.write("/results/fixture.json", JSON.stringify({ topics, members }));
console.log("Created benchmark members, topics and articles.");
