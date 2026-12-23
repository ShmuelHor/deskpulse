// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StateBanner } from '../../src/app/state-banner.js';
import { renderWithTheme } from '../support/render-with-theme.js';

afterEach(cleanup);

describe('StateBanner', () => {
  it('announces its title and text as a status', () => {
    renderWithTheme(
      <StateBanner tone="warn" icon="!" title="Services are down." text="Retrying." />,
    );

    expect(screen.getByRole('status').textContent).toContain('Services are down. Retrying.');
  });

  it('runs the action and the secondary action when they are clicked', async () => {
    const user = userEvent.setup();
    const action = vi.fn();
    const secondary = vi.fn();
    renderWithTheme(
      <StateBanner
        tone="focus"
        icon="o"
        title="Focus on"
        action={{ label: 'Stop', onClick: action }}
        secondary={{ label: 'Later', onClick: secondary }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await user.click(screen.getByRole('button', { name: 'Later' }));

    expect([action, secondary].map((fn) => fn.mock.calls.length)).toEqual([1, 1]);
  });

  it('shows no buttons when it has no actions', () => {
    renderWithTheme(<StateBanner tone="warn" icon="!" title="Heads up" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
