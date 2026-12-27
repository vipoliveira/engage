const TWITTER_SNOWFLAKE_EPOCH_MS = 1288834974657n;
const MIN_REASONABLE_MS = Date.UTC(2010, 10, 4);
const MAX_REASONABLE_MS = Date.UTC(2100, 0, 1);

export function isValidIsoDateTime(value: string | null | undefined): boolean {
  if (!value) return false;
  return !Number.isNaN(Date.parse(value));
}

export function snowflakeToIso(statusId: string | null | undefined): string | null {
  if (!statusId || !/^\d{10,}$/.test(statusId)) return null;

  try {
    const timestampMs = Number((BigInt(statusId) >> 22n) + TWITTER_SNOWFLAKE_EPOCH_MS);
    if (!Number.isFinite(timestampMs)) return null;
    if (timestampMs < MIN_REASONABLE_MS || timestampMs > MAX_REASONABLE_MS) return null;
    const iso = new Date(timestampMs).toISOString();
    return isValidIsoDateTime(iso) ? iso : null;
  } catch {
    return null;
  }
}

export function resolveCreatedAt(
  datetime: string | null | undefined,
  statusId: string | null | undefined,
): string {
  if (isValidIsoDateTime(datetime)) return datetime ?? "";
  return snowflakeToIso(statusId) ?? "";
}
