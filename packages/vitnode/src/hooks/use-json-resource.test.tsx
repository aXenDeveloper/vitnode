import {
  act,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useJsonResource } from "./use-json-resource";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads private JSON, refreshes on success and keeps data on rejection", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([1]))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([2]))
    .mockResolvedValueOnce(new Response(null, { status: 409 }));
  vi.stubGlobal("fetch", request);
  const { result } = renderHook(() =>
    useJsonResource<number[], number>("/data"),
  );
  await waitFor(() => expect(result.current.data).toEqual([1]));
  await act(async () => {
    expect(await result.current.write(2)).toBe(true);
  });
  expect(request).toHaveBeenNthCalledWith(
    2,
    "/data",
    expect.objectContaining({
      body: "2",
      method: "POST",
    }),
  );
  expect(result.current.data).toEqual([2]);
  await act(async () => {
    expect(await result.current.write(3)).toBe(false);
  });
  expect(result.current.failed).toBe(true);
  expect(result.current.data).toEqual([2]);
  expect(request).toHaveBeenCalledTimes(4);
});

it("discards private data when the resource changes", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([1]))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", request);
  const { result, rerender } = renderHook(
    (url: string) => useJsonResource(url),
    {
      initialProps: "/a",
    },
  );
  await waitFor(() => expect(result.current.data).toEqual([1]));
  rerender("/b");
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.data).toBeUndefined();
});

it("keeps a rejected form intact and resets after a successful refresh", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(["Ready"]))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json(["Updated"]));
  vi.stubGlobal("fetch", request);
  function Editor() {
    const { data, failed, submit } = useJsonResource<string[], string>("/data");

    return (
      <form
        aria-label="Editor"
        onSubmit={submit(fields => String(fields.get("text")))}
      >
        <input name="text" />
        <button type="submit">Save</button>
        {failed && <span>Rejected</span>}
        <output>{data?.[0]}</output>
      </form>
    );
  }
  const view = render(<Editor />);
  await view.findByText("Ready");
  const field = view.getByRole("textbox");
  const form = view.getByRole("form");
  fireEvent.change(field, { target: { value: "Updated" } });
  fireEvent.submit(form);
  await view.findByText("Rejected");
  expect(field).toHaveProperty("value", "Updated");
  fireEvent.submit(form);
  await view.findByText("Updated");
  expect(field).toHaveProperty("value", "");
});
