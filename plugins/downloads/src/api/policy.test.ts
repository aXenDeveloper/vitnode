import { describe, expect, it } from "vitest";

import { canActivate, canDownload, isPackage, periods } from "./policy";

const day = (offset: number) => new Date(Date.UTC(2026, 11, 1 + offset));
const standing = { refundPending: false, revokedAt: null };
const durations = { useDays: 10, updateDays: 5, downloadDays: 20 };
const initial = { ...standing, ...periods(day(0), durations) };
describe("license windows", () => {
  it("keeps earlier versions downloadable past the update and installation limits", () => {
    expect(canActivate(initial, day(10))).toBe(false);
    expect(canDownload(initial, day(4), day(19))).toBe(true);
    expect(canDownload(initial, day(5), day(19))).toBe(false);
    expect(canDownload(initial, day(4), day(20))).toBe(false);
  });
  it("queues a renewal behind each live term and restarts a lapsed one", () => {
    const next = { ...standing, ...periods(day(7), durations, initial) };
    expect(next.useUntil).toEqual(day(20));
    expect(next.updatesUntil).toEqual(day(12));
    expect(next.downloadUntil).toEqual(day(40));
    expect(canActivate(next, day(9))).toBe(false);
    expect(canActivate(next, day(10))).toBe(true);
    expect(canDownload(next, day(1), day(19))).toBe(false);
    expect(canDownload(next, day(1), day(20))).toBe(true);
  });
  it("does not grant credit for a gap in access", () => {
    expect(periods(day(30), durations, initial)).toEqual(
      periods(day(30), durations),
    );
  });
  it("supports unlimited access for a free claim", () => {
    const grant = {
      ...standing,
      ...periods(day(0), {
        useDays: null,
        updateDays: null,
        downloadDays: null,
      }),
    };
    expect(canDownload(grant, day(9000), day(9000))).toBe(true);
    expect(canActivate(grant, day(9000))).toBe(true);
  });
  it.each([{ revokedAt: day(2) }, { refundPending: true }])(
    "blocks consumption while unavailable (%o)",
    flags => {
      const grant = { ...initial, ...flags };
      expect(canDownload(grant, day(1), day(2))).toBe(false);
      expect(canActivate(grant, day(2))).toBe(false);
    },
  );
});
describe("private release attachments", () => {
  it.each([
    ["docs.pdf", "application/pdf", "%PDF-1.6", true],
    ["plugin.zip", "application/zip", "PK\x03\x04", true],
    ["plugin.zip", "application/zip", "<html>", false],
    ["docs.pdf", "application/zip", "PK\x03\x04", false],
    ["docs.pdf", "application/pdf", "PK\x03\x04", false],
    ["../plugin.zip", "application/zip", "PK\x03\x04", false],
  ] as const)(
    "checks %s (%s) and its signature",
    async (name, type, content, expected) => {
      expect(await isPackage(new File([content], name, { type }))).toBe(
        expected,
      );
    },
  );
});
