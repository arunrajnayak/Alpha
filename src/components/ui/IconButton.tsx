'use client';

import { Button } from '@heroui/react/button';
import type { ComponentProps } from 'react';

export function IconButton({ className = '', ...props }: Omit<ComponentProps<typeof Button>, 'className'> & {
  className?: string;
  'aria-label': string;
}) {
  return <Button {...props} isIconOnly className={`alpha-icon ${className}`} />;
}
