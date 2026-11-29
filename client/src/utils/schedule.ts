const ETHIOPIC_MONTHS = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
];

function gregorianYmdToEthiopic(
  year: number,
  month: number,
  day: number
): { year: number; month: number; day: number } {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  const jdn =
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;
  const r = (jdn - 1723856) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const ethYear =
    4 * Math.floor((jdn - 1723856) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const ethMonth = Math.floor(n / 30) + 1;
  const ethDay = (n % 30) + 1;
  return { year: ethYear, month: ethMonth, day: ethDay };
}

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

export function formatEthiopianDateTime(
  iso: string | null | undefined,
  timeZone?: string,
  options?: { includeWeekday?: boolean; includeTime?: boolean }
): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return 'Not scheduled';
  const date = new Date(iso);
  const includeWeekday = options?.includeWeekday ?? false;
  const includeTime = options?.includeTime ?? true;

  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      calendar: 'ethiopic',
      ...(includeWeekday ? { weekday: 'short' } : {}),
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      ...(timeZone ? { timeZone } : {}),
    });
    const parts = fmt.formatToParts(date);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal' && p.type !== 'era') {
        map[p.type] = p.value;
      }
    }

    const ethYearNum = Number(map.year);
    const gregYearNum = date.getUTCFullYear();
    if (map.month && map.day && map.year && Math.abs(ethYearNum - gregYearNum) >= 7) {
      const dateStr = `${includeWeekday && map.weekday ? `${map.weekday}, ` : ''}${map.month} ${map.day}, ${map.year}`;
      if (!includeTime) return dateStr;
      const timeStr = `${map.hour || '00'}:${map.minute || '00'}${map.dayPeriod ? ` ${map.dayPeriod}` : ''}`;
      return `${dateStr} · ${timeStr}`;
    }
  } catch {
    // Fallback to astronomical converter below
  }

  const localYmd = extractLocalDateInput(iso, timeZone || 'UTC');
  const [gy, gm, gd] = localYmd.split('-').map(Number);
  const eth = gregorianYmdToEthiopic(gy, gm, gd);
  const monthName = ETHIOPIC_MONTHS[eth.month - 1] || String(eth.month);
  const weekday = includeWeekday
    ? `${new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        ...(timeZone ? { timeZone } : {}),
      }).format(date)}, `
    : '';
  const dateStr = `${weekday}${monthName} ${eth.day}, ${eth.year}`;
  if (!includeTime) return dateStr;
  const timeStr = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
  return `${dateStr} · ${timeStr}`;
}

export function formatEthiopianYmd(ymd: string | null | undefined): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return '';
  const [y, m, d] = ymd.trim().split('-').map(Number);
  const eth = gregorianYmdToEthiopic(y, m, d);
  const monthName = ETHIOPIC_MONTHS[eth.month - 1] || String(eth.month);
  return `${monthName} ${eth.day}, ${eth.year}`;
}

export function formatDateTimeInZone(
  iso: string | null | undefined,
  timeZone: string
): string {
  return formatEthiopianDateTime(iso, timeZone, {
    includeWeekday: true,
    includeTime: true,
  });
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
