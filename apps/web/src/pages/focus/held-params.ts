import type { Alert } from '@deskpulse/shared/alerts';

import { isolated } from './app-names.js';

const BYTES_PER_MB = 1_048_576;
/** The params that are process names. */
const NAME_PARAMS: readonly string[] = ['comm', 'culprit'];

export interface HeldWords {
  readonly unknownApp: string;
  /** The name of a resource identifier such as `cpu`. */
  readonly resource: (id: string) => string;
}

/**
 * A held alert's values as its text shows them. Alerts held before the names matched the
 * texts carry `comm` for `culprit`, and `bytesPerHour` for `mbPerHour`.
 */
export function heldParams({ type, params }: Alert, words: HeldWords): Alert['params'] {
  const { bytesPerHour, ...rest } = params;
  const shown: Alert['params'] =
    typeof bytesPerHour === 'number'
      ? { mbPerHour: Math.round(bytesPerHour / BYTES_PER_MB), ...rest }
      : rest;
  const named = Object.fromEntries(
    Object.entries(shown).map(([key, value]) => [
      key,
      NAME_PARAMS.includes(key) && value !== '' ? isolated(String(value)) : value,
    ]),
  );
  if (type !== 'pressure-incident') {
    return named;
  }
  const { resource } = named;
  return {
    ...named,
    culprit: named['culprit'] || named['comm'] || words.unknownApp,
    ...(typeof resource === 'string' ? { resource: words.resource(resource) } : {}),
  };
}
