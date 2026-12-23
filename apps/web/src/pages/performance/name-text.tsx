import Typography from '@mui/material/Typography';

/**
 * An app, process or container name: untrusted text, kept in its own direction. Only a name
 * longer than its whole line is shortened, with the full one in the tooltip.
 */
export function NameText({ name }: { readonly name: string }): React.JSX.Element {
  return (
    <Typography
      component="bdi"
      variant="inherit"
      noWrap
      title={name}
      sx={{ display: 'block', minWidth: 0, maxWidth: '100%' }}
    >
      {name}
    </Typography>
  );
}
