import MuiSwitch, { switchClasses } from '@mui/material/Switch';
import type { SxProps, Theme } from '@mui/material/styles';

export interface SwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  /** The accessible name; the switch shows no text of its own. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Lets a visible `<label htmlFor>` toggle the switch. */
  readonly id?: string;
  /** The element that explains the switch to screen readers. */
  readonly describedBy?: string;
}

/** A knob on a `line` track that turns the accent when on. */
const switchSx: SxProps<Theme> = (theme) => ({
  [`& .${switchClasses.thumb}`]: { backgroundColor: theme.vars.palette.tokens.knob },
  [`& .${switchClasses.track}`]: {
    backgroundColor: theme.vars.palette.tokens.line,
    opacity: 1,
  },
  [`& .${switchClasses.switchBase}.${switchClasses.checked} + .${switchClasses.track}`]: {
    backgroundColor: theme.vars.palette.tokens.accent,
    opacity: 1,
  },
});

/** An on/off switch. Its track turns the accent when on. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  id,
  describedBy,
}: SwitchProps): React.JSX.Element {
  return (
    <MuiSwitch
      checked={checked}
      color="success"
      disabled={disabled}
      onChange={(_event, next): void => onChange(next)}
      slotProps={{ input: { id, 'aria-label': label, 'aria-describedby': describedBy } }}
      sx={switchSx}
    />
  );
}
