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
