import { settingsFixture } from '@deskpulse/shared/fixtures/data';
import { describe, expect, it } from 'vitest';

import {
  applyChanges,
  hasChanges,
  NO_CHANGES,
  withChange,
  withoutSaved,
} from '../../../src/pages/settings/settings-changes.js';

describe('settings changes', () => {
  it('writes only what changed and keeps the rest as read', () => {
    const fresh = { ...settingsFixture, trackingPaused: true };

    expect(applyChanges(fresh, { language: 'en' })).toEqual({ ...fresh, language: 'en' });
  });

  it('adds and removes apps one by one, keeping those added elsewhere', () => {
    const fresh = { ...settingsFixture, systemApps: ['a', 'added-elsewhere'] };

    const next = applyChanges(fresh, { systemApps: { a: false, b: true } });

    expect(next.systemApps).toEqual(['added-elsewhere', 'b']);
  });

  it('keeps a choice altered while the earlier one was being saved', () => {
    const sent = withChange(NO_CHANGES, { trackingPaused: true, excludedApps: { a: true } });
    const pending = withChange(sent, { excludedApps: { a: false } });

    expect(withoutSaved(pending, sent)).toEqual({
      excludedApps: { a: false },
      systemApps: {},
      alertSensitivity: {},
    });
  });

  it('has nothing left once everything sent is saved', () => {
    const sent = withChange(NO_CHANGES, { theme: 'dark', systemApps: { a: true } });

    expect(hasChanges(withoutSaved(sent, sent))).toBe(false);
  });
});
