import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Stack from '@mui/material/Stack';
import { useTranslation } from 'react-i18next';

import { Button } from '../components/button.js';
import type { WidgetGridController } from './use-widget-grid.js';

/**
 * The page header's layout buttons: "Edit layout", and in edit mode reset, cancel, add and
 * done (DESIGN §6). Put it in the page header's controls; it needs the same controller as the grid.
 */
export function WidgetEditControls({
  grid,
}: {
  readonly grid: WidgetGridController;
}): React.JSX.Element {
  const { t } = useTranslation('widgets');
  if (!grid.editing) {
    return (
      <Button
        startIcon={<EditOutlinedIcon />}
        disabled={grid.loadState !== 'ready'}
        onClick={grid.startEdit}
      >
        {t('edit.start')}
      </Button>
    );
  }
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
      <Button disabled={grid.saving} onClick={grid.reset}>
        {t('edit.reset')}
      </Button>
      <Button disabled={grid.saving} onClick={grid.cancel}>
        {t('edit.cancel')}
      </Button>
      <Button
        startIcon={<AddIcon />}
        aria-expanded={grid.drawerOpen}
        disabled={grid.saving}
        onClick={grid.toggleDrawer}
      >
        {t('edit.add')}
      </Button>
      <Button variant="primary" disabled={grid.saving} onClick={grid.done}>
        {t('edit.done')}
      </Button>
    </Stack>
  );
}
