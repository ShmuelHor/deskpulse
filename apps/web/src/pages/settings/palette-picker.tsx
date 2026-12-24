import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import type { SxProps, Theme } from '@mui/material/styles';
import Tooltip from '@mui/material/Tooltip';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { PaletteId, palettes } from '../../theme/color-tokens.js';
import { useTheme } from '../../theme/theme-provider.js';

const SWATCH_PX = 28;
const RING_PX = 6;
const OUTLINE_PX = 2;

/** The accent inside a ring of its background (DESIGN §8); the chosen one is outlined in ink. */
function swatchSx(bg: string, accent: string, chosen: boolean): SxProps<Theme> {
  return (theme) => ({
    boxSizing: 'border-box',
    display: 'block',
    inlineSize: SWATCH_PX,
    blockSize: SWATCH_PX,
    borderRadius: '50%',
    backgroundColor: accent,
    border: `${RING_PX}px solid ${bg}`,
    outline: `${OUTLINE_PX}px solid ${chosen ? theme.vars.palette.tokens.ink : theme.vars.palette.tokens.line}`,
    '.Mui-focusVisible &': {
      outline: `${OUTLINE_PX}px solid ${theme.vars.palette.tokens.ring}`,
      outlineOffset: OUTLINE_PX,
    },
  });
}

interface PalettePickerProps {
  readonly value: PaletteId;
  readonly onChange: (palette: PaletteId) => void;
}

/** A row of swatches, one per palette, each showing its colors in the current mode. */
export function PalettePicker({ value, onChange }: PalettePickerProps): React.JSX.Element {
  const { t } = useTranslation('settings');
  const { resolved } = useTheme();
  const id = useId();
  return (
    <FormControl sx={{ gap: 1 }}>
      <FormLabel id={id} sx={{ typography: 'label' }}>
        {t('palette.label')}
      </FormLabel>
      <RadioGroup
        row
        aria-labelledby={id}
        value={value}
        onChange={(event): void => onChange(PaletteId.parse(event.target.value))}
        sx={{ gap: 1 }}
      >
        {PaletteId.options.map((palette) => {
          const { bg, accent } = palettes[palette][resolved];
          const name = t(`palette.${palette}`);
          return (
            <Tooltip key={palette} title={name}>
              <Radio
                value={palette}
                icon={<Box component="span" sx={swatchSx(bg, accent, false)} />}
                checkedIcon={<Box component="span" sx={swatchSx(bg, accent, true)} />}
                slotProps={{ input: { 'aria-label': name } }}
              />
            </Tooltip>
          );
        })}
      </RadioGroup>
    </FormControl>
  );
}
