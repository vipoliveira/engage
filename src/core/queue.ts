import type { QueueFilters, QueueItem, StatusCounts } from "./types";

export function listItems(stateItems: Record<string, QueueItem>): QueueItem[] {
  return Object.values(stateItems);
}

export function countByStatus(items: QueueItem[]): StatusCounts {
  const counts: StatusCounts = { pending: 0, replied: 0, ignored: 0 };
  for (const item of items) {
    counts[item.status] += 1;
  }
  return counts;
}

export function pendingCount(items: QueueItem[]): number {
  return items.reduce((total, item) => total + (item.status === "pending" ? 1 : 0), 0);
}

function matchesAuthor(item: QueueItem, query: string): boolean {
  const normalized = query.trim().replace(/^@+/, "").toLowerCase();
  if (!normalized) return true;
  return (
    item.authorHandle.toLowerCase().includes(normalized) ||
    item.authorName.toLowerCase().includes(normalized)
  );
}

export function filterAndSortQueue(items: QueueItem[], filters: QueueFilters): QueueItem[] {
  const filtered = items.filter((item) => {
    if (item.status !== filters.status) return false;
    if (filters.type !== "all" && item.type !== filters.type) return false;
    return matchesAuthor(item, filters.authorQuery);
  });

  filtered.sort((a, b) => {
    if (filters.sort === "author") {
      const byHandle = a.authorHandle.localeCompare(b.authorHandle);
      return byHandle !== 0 ? byHandle : a.id.localeCompare(b.id);
    }
    const aTime = Date.parse(a.createdAt) || 0;
    const bTime = Date.parse(b.createdAt) || 0;
    if (aTime === bTime) {
      return a.id.localeCompare(b.id);
    }
    return filters.sort === "oldest" ? aTime - bTime : bTime - aTime;
  });

  return filtered;
}
