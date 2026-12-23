const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;

/** Keeps "<" on the left of the number inside right-to-left text. */
const LEFT_TO_RIGHT_MARK = '\u200E';

/**
 * A length of time as hours and minutes, `5:20`. Some time that is less than a minute reads
 * `<0:01`, so it does not look like none.
 */
export function formatDuration(seconds: number, language: string): string {
  if (seconds > 0 && seconds < SECONDS_PER_MINUTE) {
    return `${LEFT_TO_RIGHT_MARK}<${formatDuration(SECONDS_PER_MINUTE, language)}`;
  }
  const minutes = Math.round(seconds / SECONDS_PER_MINUTE);
  const perHour = SECONDS_PER_HOUR / SECONDS_PER_MINUTE;
  const hours = new Intl.NumberFormat(language).format(Math.floor(minutes / perHour));
  const rest = new Intl.NumberFormat(language, { minimumIntegerDigits: 2 }).format(
    minutes % perHour,
  );
  return `${hours}:${rest}`;
}

/** A share between 0 and 1 as a whole percentage. */
export function formatPercent(share: number, language: string): string {
  return new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(
    share,
  );
}

/**
 * The short name of the weekday of a `yyyy-MM-dd` date. Hebrew uses its one-letter form;
 * the English one-letter form is ambiguous.
 */
export function formatWeekday(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    weekday: language === 'he' ? 'narrow' : 'short',
    timeZone: 'UTC',
  }).format(new Date(date));
}

/** The one-letter name of the weekday, for a place where nothing longer fits. */
export function formatNarrowWeekday(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, { weekday: 'narrow', timeZone: 'UTC' }).format(
    new Date(date),
  );
}

/** The full name of the weekday of a `yyyy-MM-dd` date. */
export function formatLongWeekday(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  );
}
