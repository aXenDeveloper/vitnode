import { afterEach, describe, expect, it, vi } from "vitest";

import { shouldCronJobRun } from "./should-cron-job-run";

describe("shouldCronJobRun", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("valid cron schedules", () => {
    it("should return true when job has never run (lastRun is null)", () => {
      const schedule = "0 * * * *"; // Every hour
      const lastRun = null;

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(true);
    });

    it("should return true when enough time has passed since last run", () => {
      const schedule = "0 * * * *"; // Every hour
      const lastRun = new Date("2024-01-01T10:00:00");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-01-01T12:00:00"));

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(true);
    });

    it("should return false when not enough time has passed since last run", () => {
      const schedule = "0 * * * *"; // Every hour
      const lastRun = new Date("2024-01-01T11:30:00");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-01-01T11:45:00"));

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(false);
    });

    it("should handle every 5 minutes job correctly", () => {
      const schedule = "*/5 * * * *"; // Every 5 minutes
      const lastRun = new Date("2024-01-01T10:00:00");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-01-01T10:03:00"));

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(false);

      vi.setSystemTime(new Date("2024-01-01T10:05:00"));

      const result2 = shouldCronJobRun(schedule, lastRun);

      expect(result2).toBe(true);
    });
  });

  describe("invalid cron schedules", () => {
    it("should return false and log error for invalid cron schedule", () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const schedule = "invalid cron";
      const lastRun = null;

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(false);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringMatching(
          /\[VitNode\].*Error parsing schedule.*invalid cron/,
        ),
        expect.any(Error),
      );
    });

    it("should return false for malformed cron expression", () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const schedule = "60 * * * *"; // Invalid minute (should be 0-59)
      const lastRun = null;

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(false);
      expect(consoleErrorSpy).toHaveBeenCalled();
    });

    it("should return false for an empty cron schedule", () => {
      const consoleErrorSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      expect(shouldCronJobRun("", null)).toBe(false);
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe("edge cases", () => {
    it("should handle lastRun being exactly at the next scheduled time", () => {
      const schedule = "0 * * * *"; // Every hour
      const lastRun = new Date("2024-01-01T10:00:00");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-01-01T11:00:00"));

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(true);
    });

    it("should handle lastRun being in the future (clock skew)", () => {
      const schedule = "0 * * * *"; // Every hour
      const lastRun = new Date("2024-01-01T12:00:00");

      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-01-01T11:00:00"));

      const result = shouldCronJobRun(schedule, lastRun);

      expect(result).toBe(false);
    });
  });
});
