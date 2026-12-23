import SyncRounded from '@mui/icons-material/SyncRounded';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { isUnreachableError, useServicesStatus } from './services-status.js';
import { StateBanner } from './state-banner.js';

/**
 * The banners above every page. Today that is "the services are not answering",
 * with the time of the data on screen and a retry.
 */
export function ShellBanners(): React.JSX.Element | null {
  const { t, i18n } = useTranslation('shell');
  const queryClient = useQueryClient();
  const { unreachable, retrying, dataFrom } = useServicesStatus();
  if (!unreachable) {
    return null;
  }
  const time =
    dataFrom === undefined
      ? undefined
      : new Intl.DateTimeFormat(i18n.resolvedLanguage, { timeStyle: 'short' }).format(dataFrom);
  return (
    <StateBanner
      tone="warn"
      icon={<SyncRounded fontSize="inherit" />}
      title={t('offline.title')}
      text={time === undefined ? t('offline.textNoData') : t('offline.text', { time })}
      action={{
        label: t('offline.retry'),
        busy: retrying,
        onClick: (): void => {
          void queryClient.refetchQueries({
            type: 'active',
            predicate: (query) =>
              query.state.status === 'error' && isUnreachableError(query.state.error),
          });
        },
      }}
    />
  );
}
