import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { expect, it, vi } from "vitest";

import { DialogTitle } from "@/components/ui/dialog";
import { withIdentityConfirmation } from "@/lib/fetcher/identity-confirmation";

import { intlQueryOptions } from "../i18n/query";
import { IdentityConfirmationHost } from "./identity-confirmation-host";

vi.mock("../i18n/locale", () => ({ useLocale: () => "en" }));
vi.mock(
  "@/views/auth/identity-confirmation/identity-confirmation-content",
  () => ({
    IdentityConfirmationContent: () => <DialogTitle>Confirm</DialogTitle>,
  }),
);

it("mounts the first prompt on demand and returns focus on Escape without retrying", async () => {
  const client = new QueryClient();
  const messages = { core: { auth: { confirm_identity: {} }, global: {} } };
  client.setQueryData(
    intlQueryOptions({
      locale: "en",
      namespaces: ["core.global", "core.auth.confirm_identity"],
    }).queryKey,
    { locale: "en", messages },
  );
  render(
    <QueryClientProvider client={client}>
      <IntlProvider locale="en" messages={messages} timeZone="UTC">
        <button type="button">Save</button>
        <IdentityConfirmationHost />
      </IntlProvider>
    </QueryClientProvider>,
  );
  const target = screen.getByRole("button", { name: "Save" });
  target.focus();
  expect(screen.queryByRole("dialog")).toBeNull();
  const challenge = Response.json(
    { code: "IDENTITY_CONFIRMATION_REQUIRED", methods: ["totp"] },
    { status: 403 },
  );
  const send = vi.fn(async () => challenge);
  const pending = withIdentityConfirmation(
    { module: "users", path: "/change_email" },
    send,
  );
  const dialog = await screen.findByRole("dialog", { name: "Confirm" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(await pending).toBe(challenge);
  expect(send).toHaveBeenCalledTimes(1);
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(target);
  });
});
