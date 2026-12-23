// @vitest-environment happy-dom
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ApiError } from '../../src/api/client.js';
import { bundledResources } from '../../src/i18n/bundled.js';
import { createI18n } from '../../src/i18n/i18n.js';
import { createNotifier } from '../../src/notify/notifier.js';
import { NotifierProvider } from '../../src/notify/notifier-provider.js';
import { TOAST_COMPONENTS } from '../../src/notify/toast-content.js';
import { renderWithTheme } from '../support/render-with-theme.js';

const SERVER_ERROR = 500;

describe('NotifierProvider', () => {
  afterEach(cleanup);

  it.each(['success', 'info', 'warning', 'error'] as const)(
    'draws a %s toast with the theme, not the library colors',
    async (variant) => {
      const notifier = createNotifier(createI18n(bundledResources, document.createElement('html')));
      renderWithTheme(<NotifierProvider notifier={notifier}>{null}</NotifierProvider>);

      act(() =>
        variant === 'error'
          ? notifier.error(new Error('down'))
          : notifier[variant]('common:notify.degraded'),
      );

      const toast = await screen.findByRole('alert');
      expect(toast.className).toContain('MuiSnackbarContent-root');
      expect(document.querySelector('.notistack-MuiContent')).toBeNull();
    },
  );

  it('replaces the content of every variant the library has', () => {
    expect(Object.keys(TOAST_COMPONENTS).sort()).toEqual([
      'default',
      'error',
      'info',
      'success',
      'warning',
    ]);
  });

  it('shows toasts in the UI language, with the request id on errors', async () => {
    const i18n = createI18n(bundledResources, document.createElement('html'));
    const notifier = createNotifier(i18n);
    renderWithTheme(<NotifierProvider notifier={notifier}>{null}</NotifierProvider>);

    act(() => notifier.error(new ApiError('week', SERVER_ERROR, 'boom', 'req-42')));
    act(() => notifier.success('common:notify.degraded'));
    await act(async () => i18n.changeLanguage('en'));
    act(() => notifier.error(new ApiError('week', SERVER_ERROR, 'boom', 'req-43')));

    expect(
      await screen.findByText(i18n.t('notify.errorWithId', { requestId: 'req-42', lng: 'he' })),
    ).toBeTruthy();
    expect(await screen.findByText('Something went wrong. Request ID: req-43')).toBeTruthy();
  });
});
