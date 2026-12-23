import type { LayoutWidget } from '@deskpulse/shared/layouts/layout';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import type { SxProps, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { Button } from '../components/button.js';
import {
  definitionOf,
  optionsOf,
  SIZE_PRESETS,
  viewOf,
  type WidgetSize,
} from './widget-registry.js';

function choiceSx(selected: boolean): SxProps<Theme> {
  return (theme) => ({
    backgroundColor: selected ? theme.vars.palette.tokens.accentSoft : 'transparent',
    color: selected ? theme.vars.palette.tokens.accentText : theme.vars.palette.tokens.ink,
    border: `1px solid ${theme.vars.palette.tokens.line}`,
  });
}

const MENU_MIN_WIDTH_PX = 240;

interface ChoiceProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

/** One choice of a group: a pill, with the accent only on the chosen one (DESIGN §8, segmented control). */
function Choice({ label, selected, onSelect }: ChoiceProps): React.JSX.Element {
  return (
    <Chip
      clickable
      label={label}
      onClick={onSelect}
      aria-pressed={selected}
      sx={choiceSx(selected)}
    />
  );
}

function Group({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <Box component="section" aria-label={label}>
      <Typography variant="label" sx={{ marginBlockEnd: 1 }}>
        {label}
      </Typography>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
        {children}
      </Stack>
    </Box>
  );
}

export interface WidgetMenuProps {
  readonly widget: LayoutWidget;
  readonly name: string;
  readonly anchor: HTMLElement;
  readonly onClose: () => void;
  readonly onView: (view: string) => void;
  readonly onSize: (size: WidgetSize) => void;
  readonly onOption: (key: string, value: boolean) => void;
  readonly onRemove: () => void;
}

/** The ⋯ menu of a tile: view, size presets, options and remove (SPEC §6.2). */
export function WidgetMenu({
  widget,
  name,
  anchor,
  onClose,
  onView,
  onSize,
  onOption,
  onRemove,
}: WidgetMenuProps): React.JSX.Element {
  const { t } = useTranslation('widgets');
  const { views, options } = definitionOf(widget.id);
  const view = viewOf(widget);
  const values = optionsOf(widget);
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={onClose}
      slotProps={{ paper: { role: 'dialog', 'aria-label': t('menu.open', { name }) } }}
    >
      <Stack spacing={3} sx={{ padding: 4, minInlineSize: MENU_MIN_WIDTH_PX }}>
        {views.length > 0 && (
          <Group label={t('menu.view')}>
            {views.map((candidate) => (
              <Choice
                key={candidate}
                label={t(`views.${candidate}`)}
                selected={candidate === view}
                onSelect={(): void => onView(candidate)}
              />
            ))}
          </Group>
        )}
        <Group label={t('menu.size')}>
          {Object.entries(SIZE_PRESETS).map(([preset, size]) => (
            <Choice
              key={preset}
              label={t(`sizes.${preset}`)}
              selected={size.w === widget.w && size.h === widget.h}
              onSelect={(): void => onSize(size)}
            />
          ))}
        </Group>
        <Box component="section" aria-label={t('menu.options')}>
          <Typography variant="label">{t('menu.options')}</Typography>
          {options.map(({ key }) => (
            <FormControlLabel
              key={key}
              sx={{ display: 'flex', justifyContent: 'space-between', marginInline: 0 }}
              labelPlacement="start"
              label={t(`options.${key}`)}
              control={
                <Switch
                  checked={values[key] === true}
                  onChange={(_event, checked): void => onOption(key, checked)}
                />
              }
            />
          ))}
        </Box>
        <Button onClick={onRemove}>{t('menu.remove')}</Button>
      </Stack>
    </Popover>
  );
}
