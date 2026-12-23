import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutline from '@mui/icons-material/ErrorOutlined';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import Box from '@mui/material/Box';
import SnackbarContent from '@mui/material/SnackbarContent';
import type { CustomContentProps, SnackbarProviderProps } from 'notistack';
import { forwardRef, type ReactNode } from 'react';

const ICONS: Readonly<Record<string, ReactNode>> = {
  success: <CheckCircleOutline fontSize="small" />,
  info: <InfoOutlined fontSize="small" />,
  warning: <WarningAmberOutlined fontSize="small" />,
  error: <ErrorOutline fontSize="small" />,
};

/**
 * One toast, drawn with MUI so the theme colors it (DESIGN §8: ink with bg text). notistack's
 * own content has a fixed green, red, orange or blue per variant.
 */
const ToastContent = forwardRef<HTMLDivElement, CustomContentProps>(function ToastContent(
  { message, variant, style },
  ref,
) {
  return (
    <SnackbarContent
      ref={ref}
      {...(style === undefined ? {} : { style })}
      message={
        <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {ICONS[variant]}
          {message}
        </Box>
      }
    />
  );
});

/** Every variant notistack has, so none falls back to the library's colors. */
export const TOAST_COMPONENTS = {
  default: ToastContent,
  success: ToastContent,
  info: ToastContent,
  warning: ToastContent,
  error: ToastContent,
} satisfies NonNullable<SnackbarProviderProps['Components']>;
