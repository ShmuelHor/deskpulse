import Box from '@mui/material/Box';
import { Outlet, useRouterState } from '@tanstack/react-router';

import type { PageRoute } from '../router/page-route.js';
import { PageErrorBoundary } from './error-boundaries.js';
import { Sidebar } from './sidebar.js';

interface LayoutProps {
  readonly pages: readonly PageRoute[];
}

/**
 * The app shell: the glass sidebar and the content beside it. The content holds
 * the state banners and the current page; while the services do not answer, the
 * page is dimmed because what it shows may be old.
 */
export function Layout({ pages }: LayoutProps): React.JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 4.5,
        padding: 4.5,
        boxSizing: 'border-box',
        blockSize: '100dvh',
      }}
    >
      <Sidebar pages={pages} />
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minInlineSize: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 3.5,
          overflowY: 'auto',
          paddingBlock: 1,
          paddingInline: 0.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3.5,
          }}
        >
          <PageErrorBoundary resetKey={pathname}>
            <Outlet />
          </PageErrorBoundary>
        </Box>
      </Box>
    </Box>
  );
}
