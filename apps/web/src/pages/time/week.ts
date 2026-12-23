import type { AppTotal, WeekReport } from '@deskpulse/shared/reports';

const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 'yyyy-MM-dd'.length;

/** The two weeks the page compares, and where today falls in the current one. */
export interface WeekDates {
  readonly start: string;
  readonly previousStart: string;
  /** 0 on the first day of the week (Sunday, as the reports service counts it). */
  readonly todayIndex: number;
}

/** A calendar date as `yyyy-MM-dd`, a number of days from the given local day. */
function isoDay(local: Date, offset: number): string {
  // Built in UTC, so a daylight saving change cannot move the date.
  const utc = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
  return new Date(utc + offset * MS_PER_DAY).toISOString().slice(0, ISO_DATE_LENGTH);
}

/** The week `now` is in and the one before it, in the computer's own time zone. */
export function weekDates(now: Date): WeekDates {
  const todayIndex = now.getDay();
  return {
    start: isoDay(now, -todayIndex),
    previousStart: isoDay(now, -todayIndex - DAYS_PER_WEEK),
    todayIndex,
  };
}

/** One weekday of both weeks, in seconds. */
export interface DayPair {
  readonly date: string;
  readonly seconds: number;
  readonly previousSeconds: number;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export function dayPairs(week: WeekReport, previous: WeekReport, todayIndex: number): DayPair[] {
  return week.days.map((day, index) => ({
    date: day.date,
    seconds: day.totalSeconds,
    previousSeconds: previous.days[index]?.totalSeconds ?? 0,
    isToday: index === todayIndex,
    isFuture: index > todayIndex,
  }));
}

/**
 * This week minus last week over the days already over, so an unfinished day never reads as
 * a drop. `undefined` when there is nothing to compare yet.
 */
export function changeSoFar(days: readonly DayPair[]): number | undefined {
  const over = days.filter((day) => !day.isToday && !day.isFuture);
  if (!over.some((day) => day.previousSeconds > 0)) {
    return undefined;
  }
  return over.reduce((sum, day) => sum + day.seconds - day.previousSeconds, 0);
}

/** The average of the days so far, today included. */
export function dailyAverage(totalSeconds: number, todayIndex: number): number {
  return totalSeconds / (todayIndex + 1);
}

/** One app's seconds on each day of the week. A day whose top list leaves it out counts as zero. */
export function appByDay(week: WeekReport, appId: AppTotal['appId']): number[] {
  return week.days.map((day) => day.topApps.find((app) => app.appId === appId)?.seconds ?? 0);
}
