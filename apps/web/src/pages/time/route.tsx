import ScheduleOutlined from '@mui/icons-material/ScheduleOutlined';
import { createRoute } from '@tanstack/react-router';

import { PagePlaceholder } from '../../app/page-placeholder.js';
import type { PageRoute } from '../../router/page-route.js';
import { rootRoute } from '../../router/root-route.js';

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/time',
  component: (): React.JSX.Element => <PagePlaceholder namespace="time" />,
});

export const page: PageRoute = {
  path: 'time',
  namespace: 'time',
  order: 20,
  icon: ScheduleOutlined,
  route,
};
