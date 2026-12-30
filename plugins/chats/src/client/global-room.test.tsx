import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChatsClientMessage } from "@/contract/live";

import {
  noteGlobalRefused,
  rejoinGlobalRoom,
  useGlobalRoom,
} from "./global-room";
import { setLiveConnection } from "./live-store";

const send = vi.fn<(frame: ChatsClientMessage) => void>();
const sent = () => send.mock.calls.map(([frame]) => frame.type);
const connect = (id: null | string) => {
  act(() => setLiveConnection(id, send));
};

const Room = ({ isEnabled = true }: { isEnabled?: boolean }) => {
  useGlobalRoom(isEnabled);

  return null;
};

beforeEach(() => {
  send.mockClear();
});

afterEach(() => {
  cleanup();
  connect(null);
});

it("shares one subscription between the panel and a widget", () => {
  connect("first");
  const { rerender, unmount } = render(
    <>
      <Room key="panel" />
      <Room key="widget" />
    </>,
  );
  expect(sent()).toEqual(["global.join"]);

  rerender(<Room key="widget" />);
  expect(sent()).toEqual(["global.join"]);

  unmount();
  expect(sent()).toEqual(["global.join", "global.leave"]);
  // The server counts tabs, so leaving names the one that joined.
  const [join, leave] = send.mock.calls.map(([frame]) => frame);
  expect(leave).toEqual({ ...join, type: "global.leave" });
});

it("joins again on every new connection, and after it was left", () => {
  const { unmount } = render(<Room />);
  expect(sent()).toEqual([]);

  connect("first");
  connect(null);
  connect("second");
  expect(sent()).toEqual(["global.join", "global.join"]);

  unmount();
  render(<Room />);
  expect(sent().slice(2)).toEqual(["global.leave", "global.join"]);
});

it("does not follow a global chat that is not open", () => {
  connect("first");

  render(<Room isEnabled={false} />);

  expect(sent()).toEqual([]);
});

it("joins once more when access returns while the chat stayed open", () => {
  connect("first");
  render(<Room />);
  rejoinGlobalRoom();
  expect(sent()).toEqual(["global.join"]);

  noteGlobalRefused();
  rejoinGlobalRoom();
  rejoinGlobalRoom();

  expect(sent()).toEqual(["global.join", "global.join"]);
});
