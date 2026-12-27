import { describe, expect, it } from "vitest";
import { formatQueueAge, formatSyncRelative, isQueueAgeOld } from "../src/core/time";

describe("queue time formatting", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");

  it("formats compact ages and marks items older than one day", () => {
    expect(formatQueueAge("2026-12-22T11:46:00.000Z", now)).toBe("14m");
    expect(formatQueueAge("2026-12-22T07:00:00.000Z", now)).toBe("5h");
    expect(formatQueueAge("2026-12-21T12:00:00.000Z", now)).toBe("1d");
    expect(isQueueAgeOld("2026-12-21T12:00:00.000Z", now)).toBe(true);
    expect(isQueueAgeOld("2026-12-22T10:00:00.000Z", now)).toBe(false);
  });

  it("formats the sync indicator in Portuguese", () => {
    expect(formatSyncRelative("2026-12-22T11:58:00.000Z", now)).toBe("Sincronizado há 2 min");
  });
});
