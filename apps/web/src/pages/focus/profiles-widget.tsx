import type { KnownApp, Profile } from '@deskpulse/shared/focus';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Button as ActionButton } from '../../components/button.js';
import { profileSentence } from './profile-sentence.js';

interface ProfilesWidgetProps {
  readonly profiles: readonly Profile[];
  readonly knownApps: readonly KnownApp[];
  readonly compact: boolean;
  readonly onAdd: () => void;
  readonly onEdit: (profile: Profile) => void;
}

/** The profiles as a readable list: one sentence each, with everything else behind Edit. */
export function ProfilesWidget({
  profiles,
  knownApps,
  compact,
  onAdd,
  onEdit,
}: ProfilesWidgetProps): React.JSX.Element {
  const { t, i18n } = useTranslation('focus');
  const add = (
    <Box>
      <ActionButton onClick={onAdd}>{t('profiles.add')}</ActionButton>
    </Box>
  );
  return (
    <Stack spacing={1} sx={{ flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
        {profiles.length === 0 ? (
          <Typography color="text.secondary">{t('profiles.empty')}</Typography>
        ) : (
          <List aria-label={t('profiles.label')} disablePadding>
            {profiles.map((profile) => (
              <ListItem
                key={profile.id}
                disableGutters
                divider
                sx={{ gap: 2, paddingBlock: compact ? 0 : 1 }}
              >
                <Typography
                  variant={compact ? 'small' : 'body1'}
                  sx={{ flexGrow: 1, minInlineSize: 0, overflowWrap: 'anywhere' }}
                >
                  <Box component="bdi" sx={{ fontWeight: 'fontWeightBold' }}>
                    {profile.name}
                  </Box>
                  {': '}
                  {profileSentence(t, profile, knownApps, i18n.language)}
                </Typography>
                <Button
                  variant="text"
                  size="small"
                  aria-label={t('profiles.editNamed', { name: profile.name })}
                  onClick={(): void => onEdit(profile)}
                >
                  {t('edit')}
                </Button>
              </ListItem>
            ))}
          </List>
        )}
        {/* A compact tile has no room to pin the button: it scrolls with the list. */}
        {compact ? add : null}
      </Box>
      {compact ? null : add}
    </Stack>
  );
}
