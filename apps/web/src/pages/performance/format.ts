const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTE_DIGITS = 2;
const BYTES_PER_GIB = 1_073_741_824;
const PERCENT = 100;

/** A wall-clock time such as `14:20`. */
export function formatClock(ms: number, language: string): string {
  return new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ms);
}

function unit(value: number, name: 'hour' | 'minute', language: string): string {
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: name,
    unitDisplay: 'short',
  }).format(value);
}

/** A length of time in words, such as `4 min`. Never shows zero: a slowdown lasted something. */
export function formatDuration(ms: number, language: string): string {
  const total = Math.max(1, Math.round(ms / MS_PER_MINUTE));
  const hours = Math.floor(total / MINUTES_PER_HOUR);
  const minutes = total % MINUTES_PER_HOUR;
  if (hours === 0) {
    return unit(minutes, 'minute', language);
  }
  const whole = unit(hours, 'hour', language);
  return minutes === 0 ? whole : `${whole} ${unit(minutes, 'minute', language)}`;
}

/** Minutes as `3:40`, for the time left on the battery. */
export function formatHoursMinutes(minutes: number): string {
  const rest = String(minutes % MINUTES_PER_HOUR).padStart(MINUTE_DIGITS, '0');
  return `${Math.floor(minutes / MINUTES_PER_HOUR)}:${rest}`;
}

/** A percent value (0 to 100) as `84%`. */
export function formatPercent(value: number, language: string): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
    value / PERCENT,
  );
}

/** A byte count as gigabytes, such as `1.4 GB`. */
export function formatGigabytes(bytes: number, language: string): string {
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'gigabyte',
    maximumFractionDigits: 1,
  }).format(bytes / BYTES_PER_GIB);
}
