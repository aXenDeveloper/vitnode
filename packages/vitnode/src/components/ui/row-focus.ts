import type React from "react";

const KEYS = ["ArrowDown", "ArrowUp", "End", "Home"];

/**
 * Keydown handler for a list of accordion rows: arrows move to the next or
 * previous row's button, Home and End to the first or last. Tab still works.
 */
export const moveRowFocus = (event: React.KeyboardEvent<HTMLElement>) => {
  if (!KEYS.includes(event.key)) return;
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      '[data-slot="accordion-trigger"]',
    ),
  ];
  const current = rows.findIndex(row => row === event.target);
  if (current === -1) return;

  event.preventDefault();
  const next = {
    ArrowDown: current + 1,
    ArrowUp: current - 1,
    End: rows.length - 1,
    Home: 0,
  }[event.key];
  rows[Math.min(Math.max(next ?? current, 0), rows.length - 1)]?.focus();
};
