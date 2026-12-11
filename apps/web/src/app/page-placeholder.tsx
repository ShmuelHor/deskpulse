import type { CSSObject, Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

const mutedStyle = (theme: Theme): CSSObject => ({ color: theme.vars.palette.tokens.muted });

/** The body of a page whose widgets have not landed yet: its title and a short note. */
export function PagePlaceholder({ namespace }: { readonly namespace: string }): React.JSX.Element {
  const { t } = useTranslation(namespace);
  return (
    <>
      <Typography variant="pageTitle">{t('title')}</Typography>
      <Typography variant="small" sx={mutedStyle}>
        {t('placeholder')}
      </Typography>
    </>
  );
}
