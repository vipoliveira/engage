export function formatQueueAge(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "n/d";

  const deltaMs = Math.max(0, now - then);
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;

  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function isQueueAgeOld(iso: string, now = Date.now()): boolean {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return false;
  return now - then >= 24 * 60 * 60 * 1000;
}

export function formatSyncRelative(iso: string | null, now = Date.now()): string {
  if (!iso) return "Ainda não sincronizado";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "Ainda não sincronizado";

  const deltaMs = Math.max(0, now - then);
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 1) return "Sincronizado agora";
  if (minutes < 60) return `Sincronizado há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Sincronizado há ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days === 1) return "Sincronizado ontem";
  return `Sincronizado há ${days} d`;
}

export function formatLastSyncFooter(iso: string | null): string {
  if (!iso) return "ainda não sincronizado";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "ainda não sincronizado";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  if (date.getTime() >= startOfToday) return `hoje, ${time}`;
  if (date.getTime() >= startOfYesterday) return `ontem, ${time}`;
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeAge(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "data desconhecida";

  const deltaMs = Math.max(0, now - then);
  const minutes = Math.floor(deltaMs / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} d`;

  const months = Math.floor(days / 30);
  if (months < 12) return `há ${months} mês${months === 1 ? "" : "es"}`;

  const years = Math.floor(days / 365);
  return `há ${years} ano${years === 1 ? "" : "s"}`;
}

export function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return "ainda não sincronizado";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "ainda não sincronizado";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
