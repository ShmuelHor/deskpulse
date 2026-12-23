import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import { createRoute } from '@tanstack/react-router';

import type { PageRoute } from '../../router/page-route.js';
import { prefetch } from '../../router/prefetch.js';
import { rootRoute } from '../../router/root-route.js';
import { layoutQuery } from '../../widgets/queries.js';
import { appsQuery, weekQuery } from './queries.js';
import { TimePage } from './time-page.js';
import { weekDates } from './week.js';

function TimeRoute(): React.JSX.Element {
  const { client } = route.useRouteContext();
  return <TimePage client={client} />;
}

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/time',
  loader: ({ context: { queryClient, client } }): void => {
    const { start, previousStart } = weekDates(new Date());
    prefetch(queryClient, layoutQuery(client, 'time'));
    prefetch(queryClient, weekQuery(client, start));
    prefetch(queryClient, weekQuery(client, previousStart));
    prefetch(queryClient, appsQuery(client));
  },
  component: TimeRoute,
});

export const page: PageRoute = {
  path: 'time',
  namespace: 'time',
  order: 20,
  icon: ScheduleOutlined,
  route,
};
