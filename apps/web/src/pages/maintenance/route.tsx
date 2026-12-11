import BuildOutlined from '@mui/icons-material/BuildOutlined';
import { createRoute } from '@tanstack/react-router';

import { PagePlaceholder } from '../../app/page-placeholder.js';
import type { PageRoute } from '../../router/page-route.js';
import { rootRoute } from '../../router/root-route.js';

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/maintenance',
  component: (): React.JSX.Element => <PagePlaceholder namespace="maintenance" />,
});

export const page: PageRoute = {
  path: 'maintenance',
  namespace: 'maintenance',
  order: 50,
  icon: BuildOutlined,
  route,
};
