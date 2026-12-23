import SpaceDashboardOutlined from '@mui/icons-material/SpaceDashboardOutlined';
import { createRoute } from '@tanstack/react-router';

import { PagePlaceholder } from '../../app/page-placeholder.js';
import type { PageRoute } from '../../router/page-route.js';
import { rootRoute } from '../../router/root-route.js';

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: (): React.JSX.Element => <PagePlaceholder namespace="control" />,
});

export const page: PageRoute = {
  path: '/',
  namespace: 'control',
  order: 10,
  icon: SpaceDashboardOutlined,
  route,
};
