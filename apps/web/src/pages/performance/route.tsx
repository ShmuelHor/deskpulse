import MonitorHeartOutlined from '@mui/icons-material/MonitorHeartOutlined';
import { createRoute } from '@tanstack/react-router';

import { PagePlaceholder } from '../../app/page-placeholder.js';
import type { PageRoute } from '../../router/page-route.js';
import { rootRoute } from '../../router/root-route.js';

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/performance',
  component: (): React.JSX.Element => <PagePlaceholder namespace="performance" />,
});

export const page: PageRoute = {
  path: 'performance',
  namespace: 'performance',
  order: 30,
  icon: MonitorHeartOutlined,
  route,
};
