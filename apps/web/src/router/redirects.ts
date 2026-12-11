import { type AnyRoute, createRoute, redirect } from '@tanstack/react-router';

import { rootRoute } from './root-route.js';

/**
 * Where the pages of the old UI went (T57). Bookmarks and links to them keep
 * working. The old pages' search params are dropped: the new pages do not read them.
 */
export const LEGACY_PATHS: Readonly<Record<string, string>> = {
  '/today': '/',
  '/apps': '/processes',
  '/battery': '/performance',
  '/system': '/performance',
};

/** One route per old path that replaces the URL with its new home before anything renders. */
export function legacyRedirects(): AnyRoute[] {
  return Object.entries(LEGACY_PATHS).map(([from, to]) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: from,
      beforeLoad: (): never => {
        throw redirect({ to, replace: true });
      },
    }),
  );
}
