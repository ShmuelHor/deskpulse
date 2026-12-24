import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { type ReactNode, useId } from 'react';

interface SettingsSectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** One titled tile of the page. */
export function SettingsSection({ title, children }: SettingsSectionProps): React.JSX.Element {
  const id = useId();
  return (
    <Paper component="section" aria-labelledby={id} sx={{ padding: 4 }}>
      <Stack spacing={3}>
        <Typography variant="widgetTitle" id={id}>
          {title}
        </Typography>
        {children}
      </Stack>
    </Paper>
  );
}
