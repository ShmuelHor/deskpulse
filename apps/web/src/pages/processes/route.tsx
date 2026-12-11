import FormatListBulletedOutlined from '@mui/icons-material/FormatListBulletedOutlined';
import { createRoute } from '@tanstack/react-router';

import { PagePlaceholder } from '../../app/page-placeholder.js';
import type { PageRoute } from '../../router/page-route.js';
import { rootRoute } from '../../router/root-route.js';

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: '/processes',
  component: (): React.JSX.Element => <PagePlaceholder namespace="processes" />,
});

export const page: PageRoute = {
  path: 'processes',
  namespace: 'processes',
  order: 40,
  icon: FormatListBulletedOutlined,
  route,
};
