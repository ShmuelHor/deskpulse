import type { AppPower } from '@deskpulse/shared/battery';

const energyOf = ({ averageW, seconds }: AppPower): number => averageW * seconds;

/**
 * The apps that used the most energy, heaviest first. The route ranks by average draw, which
 * puts a one-minute spike over hours of steady use. An estimate: `seconds` also counts focus
 * time on mains power.
 */
export function topConsumers(apps: readonly AppPower[], count: number): AppPower[] {
  return [...apps].sort((a, b) => energyOf(b) - energyOf(a)).slice(0, count);
}
