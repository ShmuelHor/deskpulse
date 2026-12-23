import type { WidgetId } from '@deskpulse/shared/layouts/widget-catalog';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Button } from '../components/button.js';

export interface AddDrawerProps {
  readonly available: readonly WidgetId[];
  readonly onAdd: (id: WidgetId) => void;
  /** A tile started to be dragged toward the grid (it is dropped through the grid's own drop). */
  readonly onDragStart: (id: WidgetId) => void;
  /** The drag ended, dropped or not. */
  readonly onDragEnd: () => void;
}

/** The tiles the page can still take, as buttons to click or drag onto the grid (DESIGN §6). */
export function AddDrawer({
  available,
  onAdd,
  onDragStart,
  onDragEnd,
}: AddDrawerProps): React.JSX.Element {
  const { t } = useTranslation('widgets');
  return (
    <Paper component="section" aria-label={t('edit.add')} sx={{ padding: 3, marginBlockEnd: 3 }}>
      <Stack direction="row" useFlexGap spacing={2} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <Typography variant="small">
          {available.length === 0 ? t('edit.drawerEmpty') : t('edit.drawerTitle')}
        </Typography>
        {available.map((id) => (
          <Button
            key={id}
            draggable
            aria-label={t('edit.addNamed', { name: t(`names.${id}`) })}
            onClick={(): void => onAdd(id)}
            onDragEnd={onDragEnd}
            onDragStart={(event): void => {
              // Firefox starts no drag without data.
              event.dataTransfer.setData('text/plain', id);
              onDragStart(id);
            }}
          >
            {`+ ${t(`names.${id}`)}`}
          </Button>
        ))}
      </Stack>
    </Paper>
  );
}
