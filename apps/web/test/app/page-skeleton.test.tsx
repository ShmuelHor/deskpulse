// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';

import { PageSkeleton } from '../../src/app/page-skeleton.js';
import { bundledResources } from '../../src/i18n/bundled.js';
import { createI18n } from '../../src/i18n/i18n.js';
import { renderWithTheme } from '../support/render-with-theme.js';

afterEach(cleanup);

describe('PageSkeleton', () => {
  it('is announced as busy and labelled "loading"', () => {
    const i18n = createI18n(bundledResources, document.createElement('html'));
    renderWithTheme(
      <I18nextProvider i18n={i18n}>
        <PageSkeleton />
      </I18nextProvider>,
    );

    const status = screen.getByRole('status', { name: i18n.t('loading') });
    expect(status.getAttribute('aria-busy')).toBe('true');
  });
});
