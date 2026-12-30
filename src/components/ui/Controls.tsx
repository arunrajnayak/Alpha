'use client';

import { Button } from '@heroui/react/button';
import { Input } from '@heroui/react/input';
import type { ComponentProps } from 'react';

type Styled<T> = Omit<T, 'className'> & { className?: string };

export function ActionButton({ className = '', ...props }: Styled<ComponentProps<typeof Button>>) {
  return <Button {...props} className={`alpha-action ${className}`} />;
}

export function TextInput({ className = '', ...props }: Styled<ComponentProps<typeof Input>>) {
  return <Input {...props} className={`min-w-0 text-foreground placeholder:text-dim ${className}`} />;
}

export function Field({
  label,
  helperText,
  error,
  className = '',
  ...props
}: ComponentProps<'input'> & {
  label: string;
  helperText?: React.ReactNode;
  error?: boolean;
}) {
  return (
    <label className={`grid min-w-0 gap-1 text-xs text-muted-foreground ${className}`}>
      {label}
      <TextInput {...props} aria-invalid={error} className="alpha-field" />
      {helperText && <span className={error ? 'text-loss' : ''}>{helperText}</span>}
    </label>
  );
}

export function Choice({ label, children, ...props }: ComponentProps<'select'> & { label: string }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs text-muted-foreground">
      {label}
      <select {...props} className="alpha-field">
        {children}
      </select>
    </label>
  );
}
