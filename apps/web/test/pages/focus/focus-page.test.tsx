// @vitest-environment happy-dom

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type { GatewayClient } from '../../../src/api/gateway.js';
import { FocusPage } from '../../../src/pages/focus/focus-page.js';
import { fakeClient, INACTIVE } from './fake-client.js';
import { renderFocus } from './render-focus.js';

const RETRY_TIMEOUT_MS = 5000;
const SLOW_TIMEOUT_MS = 30_000;
const PROFILE = responseFixtures.listProfiles.items[0];

function renderPage(client: GatewayClient): ReturnType<typeof renderFocus> {
  return renderFocus(<FocusPage client={client} />);
}

/** The text without the direction fences around names. */
function unfenced(element: HTMLElement): string {
  return (element.textContent ?? '').replace(/[\u2068\u2069]/gu, '');
}

function widget(name: string): Promise<HTMLElement> {
  return screen.findByRole('region', { name });
}

afterEach(cleanup);

describe('Focus page', { timeout: SLOW_TIMEOUT_MS }, () => {
  it('shows skeletons while the requests are pending', async () => {
    renderPage({
      request: (name: string) =>
        name === 'getLayout' ? Promise.resolve(null) : new Promise(() => undefined),
    } as unknown as GatewayClient);

    expect(await screen.findByRole('status', { name: 'Loading Profiles' })).toBeTruthy();
  });

  it('draws the widgets it has data for, and no last focus', async () => {
    renderPage(fakeClient().client);

    expect(await widget('Start focus')).toBeTruthy();
    expect(await widget('Profiles')).toBeTruthy();
    expect(await widget('Alerts that waited')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Last focus' })).toBeNull();
  });

  it('starts 50 minutes with the profile shown as chosen', async () => {
    const { client, request } = fakeClient({ focusState: INACTIVE });
    const { notifier } = renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Start · 50 min' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('focusStart', {
        body: { minutes: 50, profileId: PROFILE?.id },
      }),
    );
    await waitFor(() => expect(notifier.success).toHaveBeenCalledWith('focus:toast.started'));
  });

  it('starts a shorter preset', async () => {
    const { client, request } = fakeClient({ focusState: INACTIVE });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: '25 min' }));
    await userEvent.click(screen.getByRole('button', { name: 'Start · 25 min' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('focusStart', {
        body: { minutes: 25, profileId: PROFILE?.id },
      }),
    );
  });

  it('asks for a time before starting until a time', async () => {
    const { client, request } = fakeClient({ focusState: INACTIVE });
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'Until…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Start focus' }));

    expect(await screen.findByText('Choose a time of day.')).toBeTruthy();
    expect(request).not.toHaveBeenCalledWith('focusStart', expect.anything());
  });

  it('describes each profile in one sentence, without ids', async () => {
    renderPage(
      fakeClient({
        listProfiles: {
          items: [{ ...PROFILE, mutedApps: ['slack'], exceptions: ['zoom'], muteNewApps: true }],
        },
        listKnownApps: {
          items: [
            { appId: 'slack', name: 'Slack', source: 'desktop' },
            { appId: 'zoom', name: 'Zoom', source: 'desktop' },
          ],
        },
      }).client,
    );

    const list = await screen.findByRole('list', { name: 'Focus profiles' });
    expect(unfenced(list)).toContain(
      'Deep work: mutes Slack, and newly installed apps, except Zoom',
    );
  });

  it('shows hostile app names in profiles and held alerts as plain text', async () => {
    const name = '<img src=x onerror="alert(1)">';
    const alert = {
      alertKey: 'leak',
      type: 'memory-leak',
      ts: '2026-11-08T10:00:00.000Z',
      params: { comm: name, mbPerHour: 5 },
    };
    renderPage(
      fakeClient({
        listProfiles: { items: [{ ...PROFILE, mutedApps: ['evil'] }] },
        listKnownApps: { items: [{ appId: 'evil', name, source: 'desktop' }] },
        focusQueue: { items: [{ alert, queuedAt: alert.ts }] },
      }).client,
    );

    const profiles = await screen.findByRole('list', { name: 'Focus profiles' });
    const held = await screen.findByRole('list', { name: 'Alerts held back during focus' });
    expect(unfenced(profiles)).toContain(name);
    expect(unfenced(held)).toContain(`${name} grows by 5 MB per hour.`);
    expect(document.querySelector('img')).toBeNull();
  });

  it('shows empty states', async () => {
    renderPage(fakeClient({ listProfiles: { items: [] }, focusQueue: { items: [] } }).client);

    expect(await screen.findByText(/No profiles yet/u)).toBeTruthy();
    expect(await screen.findByText(/Nothing is waiting/u)).toBeTruthy();
  });

  it('creates a profile from the dialog', async () => {
    const { client, request } = fakeClient();
    const { notifier } = renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'New profile' }));
    await userEvent.type(await screen.findByLabelText('Name'), 'Reading');
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Slack' })[0] as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('createProfile', {
        body: { name: 'Reading', mutedApps: ['slack'], exceptions: [], muteNewApps: true },
      }),
    );
    await waitFor(() =>
      expect(notifier.success).toHaveBeenCalledWith('focus:toast.profileCreated'),
    );
  });

  it('keeps the dialog open and shows a message for a blank name', async () => {
    const { client, request } = fakeClient();
    renderPage(client);

    await userEvent.click(await screen.findByRole('button', { name: 'New profile' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Enter a name/u)).toBeTruthy();
    expect(request).not.toHaveBeenCalledWith('createProfile', expect.anything());
  });

  it('deletes a profile from its edit dialog, after asking', async () => {
    const { client, request } = fakeClient();
    renderPage(client);

    const profiles = await screen.findByRole('list', { name: 'Focus profiles' });
    await userEvent.click(within(profiles).getByRole('button', { name: 'Edit Deep work' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete profile' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('deleteProfile', { params: { id: PROFILE?.id } }),
    );
  });

  it('offers a retry when the profiles cannot be loaded', async () => {
    renderPage(fakeClient({ listProfiles: new Error('down') }).client);

    expect(
      await screen.findByText('Profiles could not be loaded.', undefined, {
        timeout: RETRY_TIMEOUT_MS,
      }),
    ).toBeTruthy();
  });
});
