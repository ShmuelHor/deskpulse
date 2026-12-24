import { defineRoute, type Route } from '@deskpulse/service-kit/route';
import { IdParams } from '@deskpulse/shared/common';
import {
  FocusChange,
  FocusExtend,
  FocusStart,
  FocusState,
  FocusSummary,
  HeldAlerts,
} from '@deskpulse/shared/focus';

import { extendFocus, readFocusState, startFocus, stopFocus } from '../use-cases/focus-sessions.js';
import { readHeld, readLastSummary, readSummary } from '../use-cases/focus-summaries.js';
import type { RouteDeps } from './route-deps.js';

export function focusRoutes({ store, now, timeZone }: RouteDeps): Route[] {
  return [
    defineRoute({
      method: 'GET',
      url: '/state',
      schema: { response: FocusState },
      handler: () => readFocusState(store, now()),
    }),
    defineRoute({
      method: 'POST',
      url: '/start',
      schema: { body: FocusStart, response: FocusChange },
      handler: ({ body }) => startFocus(store, body, now(), timeZone),
    }),
    defineRoute({
      method: 'POST',
      url: '/stop',
      schema: { response: FocusChange },
      handler: () => stopFocus(store, now()),
    }),
    defineRoute({
      method: 'POST',
      url: '/extend',
      schema: { body: FocusExtend, response: FocusState },
      handler: ({ body }) => extendFocus(store, body.minutes, now),
    }),
    defineRoute({
      method: 'GET',
      url: '/summary',
      schema: { response: FocusSummary.nullable() },
      handler: () => readLastSummary(store, now(), timeZone),
    }),
    defineRoute({
      method: 'GET',
      url: '/summary/:id',
      schema: { params: IdParams, response: FocusSummary },
      handler: ({ params }) => readSummary(store, params.id, now(), timeZone),
    }),
    defineRoute({
      method: 'GET',
      url: '/held',
      schema: { response: HeldAlerts },
      handler: async () => ({ items: await readHeld(store, now()) }),
    }),
  ];
}
