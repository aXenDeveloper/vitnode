import { expect, it } from "vitest";

import { focusTargetOf } from "./focus-target";

it("skips hidden or disabled mirrors of an invalid field", () => {
  const field = document.createElement("div");
  field.innerHTML = `
    <input class="hidden" type="file" aria-invalid="true">
    <input type="hidden" tabindex="0" aria-invalid="true">
    <button disabled tabindex="0" aria-invalid="true">Unavailable</button>
    <div inert><input aria-invalid="true"></div>
    <div hidden><input aria-invalid="true"></div>
    <div aria-hidden="true"><input aria-invalid="true"></div>
    <input>
    <textarea aria-invalid="true"></textarea>
  `;

  expect(focusTargetOf(field)).toBe(field.querySelector("textarea"));
});

it("prefers an editable surface over language or formatting actions", () => {
  const field = document.createElement("div");
  field.innerHTML = `
    <button>English</button>
    <button>Bold</button>
    <div contenteditable="true"></div>
  `;

  expect(focusTargetOf(field)).toBe(field.querySelector("div"));
});

it("keeps button controls focusable but skips help buttons", () => {
  const field = document.createElement("div");
  field.innerHTML = '<button data-slot="auto-form-tip">Help</button>';
  expect(focusTargetOf(field)).toBeNull();

  const trigger = document.createElement("button");
  field.append(trigger);
  expect(focusTargetOf(field)).toBe(trigger);
});
