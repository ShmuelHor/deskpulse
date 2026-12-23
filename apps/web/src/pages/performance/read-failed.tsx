import Link from '@mui/material/Link';
import { useTranslation } from 'react-i18next';

/** What stands where a part of a widget would be when its read failed: the fact and a retry. */
export function ReadFailed({ onRetry }: { readonly onRetry: () => void }): React.JSX.Element {
  const { t } = useTranslation('performance');
  return (
    <Link component="button" type="button" variant="inherit" onClick={onRetry}>
      {t('readFailed')}
    </Link>
  );
}
