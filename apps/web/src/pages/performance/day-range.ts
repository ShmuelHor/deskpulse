/** One local calendar day, as the gateway's date and range queries want it. */
export interface DayRange {
  /** `YYYY-MM-DD` in the computer's time zone. */
  readonly date: string;
  readonly startMs: number;
  readonly endMs: number;
  /** The first moment of the week that ends with this day. */
  readonly weekStartMs: number;
}

const DAYS_BEFORE_IN_WEEK = 6;
const DATE_PART_DIGITS = 2;

function pad(value: number): string {
  return String(value).padStart(DATE_PART_DIGITS, '0');
}

/** The local day holding `now`. Built from calendar parts, so a clock change keeps midnight. */
export function dayRangeOf(now: Date): DayRange {
  const midnight = (offset: number): Date =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const start = midnight(0);
  return {
    date: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    startMs: start.getTime(),
    endMs: midnight(1).getTime(),
    weekStartMs: midnight(-DAYS_BEFORE_IN_WEEK).getTime(),
  };
}
