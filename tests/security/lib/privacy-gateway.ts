import type { Settings } from '@deskpulse/shared/settings';
import type { FastifyInstance } from 'fastify';
import { pino } from 'pino';

import { toHandlerMap } from '../../../apps/gateway/src/core/route-handler.js';
import {
  DEFAULT_SETTINGS,
  type SettingsStore,
} from '../../../apps/gateway/src/core/settings-store.js';
import { handlers as focusHandlers } from '../../../apps/gateway/src/routes/focus/index.js';
import { handlers as ingestHandlers } from '../../../apps/gateway/src/routes/ingest/index.js';
import { NO_RATE_LIMIT, securityGateway } from './gateway.js';

const REPLIES: Readonly<Record<string, unknown>> = {
  'sessions POST /samples': { accepted: 1, late: 0, closed: [] },
  'system POST /samples': { accepted: 1, late: 0, alerts: [] },
  'focus POST /route': { deliver: [], queued: 0, rateLimited: 0, summary: null },
  'focus GET /state': { active: false },
  'focus GET /profiles': { items: [] },
  'focus GET /known-apps': { items: [] },
  'focus POST /known-apps': { added: 0 },
};

export interface PrivacyGateway {
  readonly app: FastifyInstance;
  /** Everything a service was sent. */
  readonly sent: () => string;
  /** Every line the gateway logged. */
  readonly logged: () => string;
}

/** The gateway with its real ingest and known-apps routes, over recording services. */
export async function privacyGateway(saved: Partial<Settings>): Promise<PrivacyGateway> {
  const calls: unknown[] = [];
  const lines: string[] = [];
  const settings: SettingsStore = {
    read: () => Promise.resolve({ ...DEFAULT_SETTINGS, ...saved }),
    readIngestSettings: () => Promise.resolve({ ...DEFAULT_SETTINGS, ...saved, pauses: [] }),
    write: (next) => Promise.resolve(next),
    readLayout: () => Promise.resolve(null),
    writeLayout: () => Promise.resolve(),
    deleteLayout: () => Promise.resolve(),
  };
  const app = await securityGateway({
    logger: pino({ level: 'trace' }, { write: (line: string) => void lines.push(line) }),
    rateLimits: NO_RATE_LIMIT,
    settings,
    handlers: toHandlerMap({ ...ingestHandlers, ...focusHandlers }),
    services: {
      call: (service, request) => {
        const key = `${service} ${request.method} ${request.path}`;
        calls.push({ key, body: request.body });
        return Promise.resolve(request.response.parse(REPLIES[key]));
      },
    },
  });
  return { app, sent: () => JSON.stringify(calls), logged: () => lines.join('') };
}
