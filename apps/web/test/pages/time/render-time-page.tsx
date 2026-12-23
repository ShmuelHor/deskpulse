import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import type { Layout } from '@deskpulse/shared/layouts/layout';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { vi } from 'vitest';

import type { GatewayClient } from '../../../src/api/gateway.js';
import { bundledResources } from '../../../src/i18n/bundled.js';
import { createI18n } from '../../../src/i18n/i18n.js';
import { TimePage } from '../../../src/pages/time/time-page.js';
import { renderWithTheme } from '../../support/render-with-theme.js';

/** A day in the middle of the fixture week. */
export const WEDNESDAY = new Date('2026-11-04T12:00:00');

/** The week the fake gateway answers with: the fixture's days, moved to start on a Sunday. */
export const sundayWeek = {
  ...responseFixtures.week,
  start: '2026-11-01',
  days: responseFixtures.week.days.map((day, index) => ({
    ...day,
    date: `2026-11-0${index + 1}`,
  })),
};

export interface Answers {
  readonly week?: unknown;
  /** The answer for the week before; the same as `week` when left out. */
  readonly previousWeek?: unknown;
  readonly listApps?: unknown;
  readonly getLayout?: Layout | null;
  /** The day the page is on; the middle of the week when left out. */
  readonly now?: Date;
}

/** Renders the Time page in English on a fake gateway; an `Error` answer rejects. */
export function renderTimePage(answers: Answers = {}): ReturnType<typeof vi.fn> {
  const all: Record<string, unknown> = {
    week: sundayWeek,
    listApps: responseFixtures.listApps,
    getLayout: null,
    ...answers,
  };
  const request = vi.fn((name: string, input?: { query?: { start?: string } }) => {
    const isPrevious = name === 'week' && input?.query?.start !== sundayWeek.start;
    const answer = isPrevious && 'previousWeek' in answers ? answers.previousWeek : all[name];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  const i18n = createI18n(bundledResources, document.createElement('html'));
  void i18n.changeLanguage('en');
  renderWithTheme(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <TimePage client={{ request } as unknown as GatewayClient} now={answers.now ?? WEDNESDAY} />
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return request;
}
