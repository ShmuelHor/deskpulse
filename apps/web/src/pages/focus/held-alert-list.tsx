import type { QueuedAlert } from '@deskpulse/shared/alerts';
import { notificationMessages } from '@deskpulse/shared/notifications';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { alertId } from './held-alerts.js';
import { heldParams } from './held-params.js';

/** Row padding in theme spacing units. */
const COMPACT_PADDING = 0.25;
const ROW_PADDING = 1;

interface HeldAlertListProps {
  readonly items: readonly QueuedAlert[];
  /** One line per alert, without the explanation. */
  readonly compact: boolean;
}

/** The body of a held alert, or nothing when it lacks a value the text needs. */
function useBody(): (alert: QueuedAlert['alert']) => string | undefined {
  const { t } = useTranslation('focus');
  return (alert): string | undefined => {
    const message = notificationMessages[alert.type];
    const params = heldParams(alert, {
      unknownApp: t('notifications.unknownApp'),
      resource: (id) => t(`notifications.resource.${id}`, { defaultValue: id }),
    });
    // The params are untrusted: `replace` keeps them from acting as options.
    return message.params.every((name) => name in params)
      ? t(message.body, { replace: params })
      : undefined;
  };
}

/** Alerts that were held back, newest first, in the same words the agent uses. */
export function HeldAlertList({ items, compact }: HeldAlertListProps): React.JSX.Element {
  const { t, i18n } = useTranslation('focus');
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });
  const bodyOf = useBody();
  const newestFirst = [...items].sort((a, b) => b.alert.ts.localeCompare(a.alert.ts));
  return (
    <List aria-label={t('queue.label')} disablePadding>
      {newestFirst.map((item) => {
        const message = notificationMessages[item.alert.type];
        const body = bodyOf(item.alert);
        return (
          <ListItem
            key={alertId(item)}
            disableGutters
            divider
            sx={{
              gap: 3,
              alignItems: 'baseline',
              paddingBlock: compact ? COMPACT_PADDING : ROW_PADDING,
            }}
          >
            <Typography variant="small" color="text.secondary" sx={{ flexShrink: 0 }}>
              {time.format(new Date(item.alert.ts))}
            </Typography>
            <Box sx={{ minInlineSize: 0, overflowWrap: 'anywhere' }}>
              <Typography variant="small">{t(message.title)}</Typography>
              {body === undefined || compact ? null : (
                <Typography variant="small" color="text.secondary">
                  {body}
                </Typography>
              )}
            </Box>
          </ListItem>
        );
      })}
    </List>
  );
}
