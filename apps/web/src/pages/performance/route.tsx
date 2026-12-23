import MonitorHeartOutlined from '@mui/icons-material/MonitorHeartOutlined';
import { createRoute } from '@tanstack/react-router';

import type { PageRoute } from '../../router/page-route.js';
import { prefetch } from '../../router/prefetch.js';
import { rootRoute } from '../../router/root-route.js';
import { dayRangeOf } from './day-range.js';
import { PerformancePage } from './performance-page.js';
import { batteryNowQuery, timelineQuery } from './queries.js';

function PerformanceRoute(): React.JSX.Element {
  const { client } = route.useRouteContext();
  return <PerformancePage client={client} />;
}

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/performance',
  loader: ({ context: { queryClient, client } }): void => {
    prefetch(queryClient, timelineQuery(client, dayRangeOf(new Date())));
    prefetch(queryClient, batteryNowQuery(client));
  },
  component: PerformanceRoute,
});

export const page: PageRoute = {
  path: 'performance',
  namespace: 'performance',
  order: 30,
  icon: MonitorHeartOutlined,
  route,
};
