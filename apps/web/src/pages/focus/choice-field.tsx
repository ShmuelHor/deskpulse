import FormControl from '@mui/material/FormControl';
import FormLabel from '@mui/material/FormLabel';
import NativeSelect from '@mui/material/NativeSelect';
import OutlinedInput from '@mui/material/OutlinedInput';
import type { SxProps, Theme } from '@mui/material/styles';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useId } from 'react';

export interface Choice {
  readonly value: string;
  /** Shown as text: it may be a name the user or the desktop made up. */
  readonly label: string;
}

interface ChoiceFieldProps {
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** A segmented control with a visible label, or a small select named for screen readers only. */
  readonly variant: 'segmented' | 'select';
}

/** The glass track and tinted active segment of DESIGN §8. */
const segmentedSx: SxProps<Theme> = (theme) => ({
  flexWrap: 'wrap',
  gap: 0.5,
  padding: 0.75,
  backgroundColor: theme.vars.palette.tokens.glass,
  border: `1px solid ${theme.vars.palette.tokens.line}`,
  borderRadius: `${theme.radii.menu}px`,
  '& .MuiToggleButton-root': {
    border: 0,
    margin: 0,
    borderRadius: `${theme.radii.control}px`,
    paddingBlock: 0.75,
    paddingInline: 3,
    textTransform: 'none',
    color: theme.vars.palette.tokens.muted,
    maxInlineSize: '14em',
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': {
    backgroundColor: theme.vars.palette.tokens.accentSoft,
    color: theme.vars.palette.tokens.accentText,
  },
});

/** A choice of one value out of a few. */
export function ChoiceField({
  label,
  choices,
  value,
  onChange,
  variant,
}: ChoiceFieldProps): React.JSX.Element {
  const id = useId();
  if (variant === 'select') {
    return (
      <NativeSelect
        input={<OutlinedInput size="small" />}
        inputProps={{ 'aria-label': label }}
        value={value}
        onChange={(event): void => onChange(event.target.value)}
        sx={{ maxInlineSize: '12em', minInlineSize: 0 }}
      >
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </NativeSelect>
    );
  }
  return (
    <FormControl sx={{ gap: 1, alignItems: 'flex-start' }}>
      <FormLabel id={id} sx={{ typography: 'label' }}>
        {label}
      </FormLabel>
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-labelledby={id}
        value={value}
        onChange={(_event, next: string | null): void => {
          // Clicking the active segment reports null: one choice always stays.
          if (next !== null) {
            onChange(next);
          }
        }}
        sx={segmentedSx}
      >
        {choices.map((choice) => (
          <ToggleButton key={choice.value} value={choice.value}>
            {choice.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </FormControl>
  );
}
