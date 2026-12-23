// @vitest-environment happy-dom

import { responseFixtures } from '@deskpulse/shared/fixtures/responses';
import { LAYOUT_VERSION } from '@deskpulse/shared/layouts/layout';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { definitionOf } from '../../../src/widgets/widget-registry.js';
import { renderTimePage } from './render-time-page.js';

const PAYLOAD = '<img src=x onerror="window.__pwned = true">';

/** The fixture apps, except that the most used one carries a hostile name. */
function hostileApps(): unknown {
  const apps = structuredClone(responseFixtures.listApps);
  const [first] = apps.items;
  if (first === undefined) {
    throw new Error('the apps fixture is empty');
  }
  first.name = PAYLOAD;
  return apps;
}

afterEach(cleanup);

describe('ST13 app name XSS (web side)', () => {
  // Playwright is not a dependency yet, so the assertion runs in a DOM environment: what
  // matters is that the hostile string stays text and never becomes an element.
  it.each(definitionOf('by-app').views)(
    'a hostile app name in the %s view renders as text',
    async (view) => {
      renderTimePage({
        listApps: hostileApps(),
        getLayout: { version: LAYOUT_VERSION, widgets: [{ id: 'by-app', w: 2, h: 2, view }] },
      });

      // The name may be part of a sentence, so match it anywhere in a text node.
      const shown = await screen.findAllByText((_, node) =>
        [...(node?.childNodes ?? [])].some(
          (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.includes(PAYLOAD),
        ),
      );

      expect(shown.length).toBeGreaterThan(0);
      expect(document.querySelector('img')).toBeNull();
    },
  );
});
