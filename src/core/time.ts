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
