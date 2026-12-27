import { describe, expect, it } from "vitest";
import { resolveCreatedAt, snowflakeToIso } from "../src/core/snowflake";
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

describe("snowflake timestamps", () => {
  it("decodes the production status id into a UTC ISO timestamp", () => {
    expect(snowflakeToIso("2136982056299028761")).toBe("2026-12-27T00:26:40.085Z");
  });

  it("keeps a valid time datetime ahead of the snowflake fallback", () => {
    expect(resolveCreatedAt("2026-12-26T16:00:00.000Z", "2136982056299028761")).toBe(
      "2026-12-26T16:00:00.000Z",
    );
    expect(resolveCreatedAt("", "2136982056299028761")).toBe("2026-12-27T00:26:40.085Z");
    expect(resolveCreatedAt("not-a-date", "2136982056299028761")).toBe("2026-12-27T00:26:40.085Z");
  });

  it("rejects non-numeric or out-of-range snowflake ids", () => {
    expect(snowflakeToIso("abc")).toBeNull();
    expect(snowflakeToIso("1")).toBeNull();
  });
});
