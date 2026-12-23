import FormHelperText from '@mui/material/FormHelperText';
import Stack from '@mui/material/Stack';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { Input, type InputProps } from '../../components/input.js';

/** React Hook Form hands back `ref`, but the design-system input forwards its DOM node as `inputRef`. */
function inputProps(
  register: UseFormRegisterReturn,
): Pick<InputProps, 'inputRef'> & Omit<UseFormRegisterReturn, 'ref'> {
  const { ref, ...rest } = register;
  return { ...rest, inputRef: ref };
}

interface TextFieldProps {
  readonly label: string;
  readonly register: UseFormRegisterReturn;
  /** The translated message shown when the field is invalid. */
  readonly error: string | undefined;
  readonly type?: InputProps['type'];
  readonly placeholder?: string;
}

/** A labelled text input wired to a form, with its error underneath. */
export function TextField({
  label,
  register,
  error,
  type,
  placeholder,
}: TextFieldProps): React.JSX.Element {
  return (
    <Stack spacing={1}>
      <Input
        label={label}
        error={error !== undefined}
        {...(type === undefined ? {} : { type })}
        {...(placeholder === undefined ? {} : { placeholder })}
        {...inputProps(register)}
      />
      {error === undefined ? null : <FormHelperText error>{error}</FormHelperText>}
    </Stack>
  );
}
