import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

const tones = {
  success: 'border-success/30 bg-success/10 text-gain',
  error: 'border-destructive/30 bg-destructive/10 text-loss',
  warning: 'border-warning/30 bg-warning/10 text-warning-text',
  info: 'border-primary/30 bg-primary/10 text-primary-text',
};

export function Notice({
  severity,
  children,
  onClose,
}: {
  severity: keyof typeof tones;
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${tones[severity]}`}
    >
      <div>{children}</div>
      {onClose && (
        <IconButton aria-label="Dismiss" onPress={onClose}>
          <X size={16} />
        </IconButton>
      )}
    </div>
  );
}
