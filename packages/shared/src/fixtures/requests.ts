import type { RouteName } from '../routes.js';
import {
  appFixture,
  FIXTURE_DATE,
  FIXTURE_IDS,
  layoutFixture,
  profileFixture,
  settingsFixture,
  windowSampleFixture,
} from './data.js';

export interface RequestFixture {
  readonly params?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

const { id: _profileId, ...profileInput } = profileFixture;
const range = { from: '2026-11-01T00:00:00.000Z', to: '2026-11-08T00:00:00.000Z' };

/** One valid request for every route: path params, query string and body. */
export const requestFixtures: { readonly [K in RouteName]: RequestFixture } = {
  session: {},
  ingest: { body: { agentVersion: '0.1.0', samples: [windowSampleFixture] } },
  dashboardToday: {},
  week: { query: { start: '2026-11-02' } },
  listApps: {},
  updateApp: { params: { id: appFixture.id }, body: { name: 'Code' } },
  batteryNow: {},
  batteryHealthTrend: { query: { days: '30' } },
  batteryPowerByApp: { query: range },
  systemIncidents: { query: range },
  systemCulprits: { query: { days: '7' } },
  systemTimeline: { query: { date: FIXTURE_DATE } },
  focusStart: { body: { profileId: FIXTURE_IDS.profile, minutes: 50 } },
  focusStop: {},
  focusExtend: { body: { minutes: 15 } },
  focusState: {},
  listProfiles: {},
  createProfile: { body: profileInput },
  updateProfile: { params: { id: FIXTURE_IDS.profile }, body: profileInput },
  deleteProfile: { params: { id: FIXTURE_IDS.profile } },
  focusLastSummary: {},
  focusSummary: { params: { id: FIXTURE_IDS.focusSession } },
  focusHeld: {},
  focusQueue: {},
  listKnownApps: {},
  reportKnownApps: { body: { items: [{ appId: 'slack', name: 'Slack', source: 'desktop' }] } },
  export: { query: { from: '2026-11-01', to: FIXTURE_DATE } },
  getSettings: {},
  updateSettings: { body: settingsFixture },
  getLayout: { params: { page: 'control' } },
  saveLayout: { params: { page: 'control' }, body: layoutFixture },
  resetLayout: { params: { page: 'control' } },
};
