import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';

import { NameText } from '../performance/name-text.js';

export interface AppChoice {
  readonly appId: string;
  /** Untrusted: it comes from the desktop. */
  readonly name: string;
}

interface AppPickerProps {
  /** Names the group for screen readers. */
  readonly label: string;
  readonly apps: readonly AppChoice[];
  readonly selected: readonly string[];
  readonly onToggle: (appId: string, on: boolean) => void;
}

const COLUMN_MIN_PX = 200;

/** A checkbox per app, in as many columns as fit. */
export function AppPicker({ label, apps, selected, onToggle }: AppPickerProps): React.JSX.Element {
  return (
    <Box
      role="group"
      aria-label={label}
      sx={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(${COLUMN_MIN_PX}px, 1fr))`,
        columnGap: 3,
      }}
    >
      {apps.map(({ appId, name }) => (
        <FormControlLabel
          key={appId}
          sx={{ marginInline: 0, minWidth: 0, '& .MuiFormControlLabel-label': { minWidth: 0 } }}
          label={<NameText name={name} />}
          control={
            <Checkbox
              checked={selected.includes(appId)}
              onChange={(_event, on): void => onToggle(appId, on)}
            />
          }
        />
      ))}
    </Box>
  );
}
