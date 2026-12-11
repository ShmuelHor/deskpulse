import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Button } from '../components/button.js';

const TITLE_WIDTH = '45%';
const NOTE_WIDTH = '70%';
const BODY_HEIGHT = '100%';

/** A widget waiting for its data: a skeleton in the shape of a title, a note and the content. */
export function WidgetSkeleton({ name }: { readonly name: string }): React.JSX.Element {
  const { t } = useTranslation('widgets');
  return (
    <Stack
      role="status"
      aria-label={t('state.loading', { name })}
      spacing={2}
      sx={{ flexGrow: 1, minHeight: 0 }}
    >
      <Skeleton variant="text" width={TITLE_WIDTH} />
      <Skeleton variant="text" width={NOTE_WIDTH} />
      <Skeleton variant="rounded" height={BODY_HEIGHT} sx={{ flexGrow: 1, minHeight: 0 }} />
    </Stack>
  );
}

interface WidgetErrorProps {
  readonly name: string;
  readonly onRetry: () => void;
}

/** A widget whose data failed to load: one plain message and a retry (DESIGN §6). */
export function WidgetError({ name, onRetry }: WidgetErrorProps): React.JSX.Element {
  const { t } = useTranslation('widgets');
  return (
    <Stack
      role="alert"
      spacing={2}
      sx={{ flexGrow: 1, alignItems: 'flex-start', justifyContent: 'center' }}
    >
      <Typography variant="small">{t('state.error', { name })}</Typography>
      <Button onClick={onRetry}>{t('state.retry')}</Button>
    </Stack>
  );
}
