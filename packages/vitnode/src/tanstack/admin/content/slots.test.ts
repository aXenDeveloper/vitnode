import { describe, expect, it } from "vitest";

import type { ContentAdminSlots } from "./slots";

import {
  contentAdminSlots,
  registeredContentRowPanels,
  setContentAdminSlots,
} from "./slots";

const slot = (name: string) => {
  const component = () => null;

  Object.defineProperty(component, "name", { value: name });

  return component;
};

describe("before anything registers", () => {
  it("is empty, and empty is a supported state", () => {
    expect(contentAdminSlots()).toEqual({});
  });

  it("offers no editorial action nobody can open", () => {
    expect(registeredContentRowPanels({})).toEqual([]);
  });
});

describe("first registration", () => {
  it("records exactly what it was handed", () => {
    const FormDialog = slot("first");

    setContentAdminSlots({ FormDialog });

    expect(contentAdminSlots().FormDialog).toBe(FormDialog);
  });

  it("records a panel under the action id it is for", () => {
    const history = slot("history");

    setContentAdminSlots({ rowPanels: { history } });

    expect(contentAdminSlots().rowPanels?.history).toBe(history);
    expect(registeredContentRowPanels()).toContain("history");
  });
});

describe("two independent modules, in either order", () => {
  it("keeps both, whichever registered first", () => {
    const FormDialog = slot("form-module");
    const history = slot("editorial-module");

    setContentAdminSlots({ FormDialog });
    setContentAdminSlots({ rowPanels: { history } });

    expect(contentAdminSlots().FormDialog).toBe(FormDialog);
    expect(contentAdminSlots().rowPanels?.history).toBe(history);
  });

  it("does not let a panel registration erase the dialog", () => {
    const FormDialog = slot("kept");

    setContentAdminSlots({ FormDialog });
    setContentAdminSlots({ rowPanels: { delivery: slot("delivery") } });

    expect(contentAdminSlots().FormDialog).toBe(FormDialog);
  });

  it("does not let a dialog registration erase the panels", () => {
    const history = slot("kept");

    setContentAdminSlots({ rowPanels: { history } });
    setContentAdminSlots({ FormDialog: slot("late") });

    expect(contentAdminSlots().rowPanels?.history).toBe(history);
  });
});

describe("the same module registering again after a hot reload", () => {
  it("replaces its own dialog with the newer component", () => {
    const before = slot("before");
    const after = slot("after");

    setContentAdminSlots({ FormDialog: before });
    setContentAdminSlots({ FormDialog: after });

    expect(contentAdminSlots().FormDialog).toBe(after);
    expect(contentAdminSlots().FormDialog).not.toBe(before);
  });

  it("replaces its own panel with the newer component", () => {
    const before = slot("before");
    const after = slot("after");

    setContentAdminSlots({ rowPanels: { history: before } });
    setContentAdminSlots({ rowPanels: { history: after } });

    expect(contentAdminSlots().rowPanels?.history).toBe(after);
  });

  it("replaces one panel without dropping its siblings", () => {
    const delivery = slot("delivery");
    const history = slot("history-v2");

    setContentAdminSlots({
      rowPanels: { delivery, history: slot("history-v1") },
    });
    setContentAdminSlots({ rowPanels: { history } });

    expect(contentAdminSlots().rowPanels?.delivery).toBe(delivery);
    expect(contentAdminSlots().rowPanels?.history).toBe(history);
  });

  it("never accumulates a second copy of a slot", () => {
    setContentAdminSlots({ rowPanels: { history: slot("v0") } });
    const slotIds = Object.keys(contentAdminSlots().rowPanels ?? {});

    for (let reload = 1; reload < 5; reload++) {
      setContentAdminSlots({ rowPanels: { history: slot(`v${reload}`) } });
    }

    expect(slotIds).toContain("history");
    expect(Object.keys(contentAdminSlots().rowPanels ?? {})).toEqual(slotIds);
  });
});

describe("which actions the row menu may offer", () => {
  it("names exactly the actions something can open", () => {
    const slots: ContentAdminSlots = { rowPanels: { history: slot("h") } };

    expect(registeredContentRowPanels(slots)).toEqual(["history"]);
  });

  it("ignores an action id nothing registered", () => {
    expect(registeredContentRowPanels({ rowPanels: {} })).toEqual([]);
  });

  /** The list implements `delete` itself, so the caller adds it. */
  it("never claims delete, which the list owns", () => {
    setContentAdminSlots({ rowPanels: { history: slot("h") } });

    expect(registeredContentRowPanels()).not.toContain("delete");
  });
});
