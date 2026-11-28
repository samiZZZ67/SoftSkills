export function extractLocalDateInput(
  iso: string | null | undefined,
  timeZone: string,
  fallbackNow: Date = new Date()
): string {
  const date = iso && Number.isFinite(Date.parse(iso)) ? new Date(iso) : fallbackNow;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch {
    // Fallback to browser local date below
  }
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function extractLocalTimeInput(
  iso: string | null | undefined,
  timeZone: string,
  fallbackTime: string
): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) {
    return fallbackTime;
  }
  const date = new Date(iso);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    if (map.hour && map.minute) {
      const hh = String(Number(map.hour) % 24).padStart(2, '0');
      return `${hh}:${map.minute}`;
    }
  } catch {
    // Fallback to configured time
  }
  return fallbackTime;
}

export function formatDateTimeInZone(
  iso: string | null | undefined,
  timeZone: string
): string {
  if (!iso) return 'Not scheduled';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function formatCountdown(
  targetIso: string | null | undefined,
  nowMs: number = Date.now()
): { totalMs: number; label: string; isDue: boolean } {
  if (!targetIso) {
    return { totalMs: 0, label: 'Unscheduled', isDue: false };
  }
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) {
    return { totalMs: 0, label: 'Unscheduled', isDue: false };
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { totalMs: 0, label: 'Due now', isDue: true };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return {
    totalMs: diffMs,
    label: `${days}d ${hh}h ${mm}m ${ss}s`,
    isDue: false,
  };
}
