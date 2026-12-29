import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { AvatarStack } from "./avatar-stack";

const users = ["Ada", "Sam", "Jo"].map(name => ({
  avatarColor: "156580",
  id: name,
  name,
  nameCode: name.toLowerCase(),
}));

const overflowLabel = (count: number) => `Plus ${count} membres`;

it("keeps every face at capacity and counts the displaced member on overflow", () => {
  const { rerender } = render(
    <AvatarStack overflowLabel={overflowLabel} slots={3} users={users} />,
  );
  expect(screen.getAllByRole("img")).toHaveLength(3);

  rerender(
    <AvatarStack
      overflowLabel={overflowLabel}
      renderMember={(user, avatar) => (
        <a href={`/users/${user.nameCode}`}>{avatar}</a>
      )}
      slots={2}
      users={users}
    />,
  );
  expect(screen.getByRole("link", { name: "Ada" }).getAttribute("href")).toBe(
    "/users/ada",
  );
  expect(screen.getAllByRole("img")).toHaveLength(1);
  expect(screen.getByText("Plus 2 membres")).toBeDefined();
});

it("reserves a single slot for the count and omits empty lists", () => {
  const { rerender } = render(
    <AvatarStack overflowLabel={overflowLabel} slots={1} users={users} />,
  );
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("Plus 3 membres")).toBeDefined();

  rerender(<AvatarStack overflowLabel={overflowLabel} users={[]} />);
  expect(screen.queryByRole("list")).toBeNull();
});
