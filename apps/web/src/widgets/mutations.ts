import { LAYOUT_VERSION, type Layout, type LayoutWidget } from '@deskpulse/shared/layouts/layout';
import type { LayoutPage, WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';

import type { GatewayClient } from '../api/gateway.js';
import { defaultLayout } from './default-layouts.js';
import { sameLayout } from './layout-model.js';
import { layoutQueryKey } from './queries.js';

/**
 * Saves a page's arrangement. A layout equal to the page's default is not stored: the key is
 * deleted, so the page follows the default again (SPEC §5 gateway).
 */
export function useSaveLayout(
  client: GatewayClient,
  page: LayoutPage,
  unavailable: ReadonlySet<WidgetId>,
): UseMutationResult<Layout | null, Error, readonly LayoutWidget[]> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (widgets: readonly LayoutWidget[]): Promise<Layout | null> => {
      if (sameLayout(widgets, defaultLayout(page, unavailable).widgets)) {
        await client.request('resetLayout', { params: { page } });
        return null;
      }
      const body: Layout = { version: LAYOUT_VERSION, widgets: [...widgets] };
      return client.request('saveLayout', { params: { page }, body });
    },
    meta: { successMessage: 'widgets:toast.saved' },
    onSuccess: (saved): void => {
      queryClient.setQueryData(layoutQueryKey(page), saved);
    },
  });
}
