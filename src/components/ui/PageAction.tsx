import type { ComponentPropsWithoutRef } from 'react';
import type { LucideIcon } from 'lucide-react';

const tones = {
  primary: 'bg-primary/10 text-primary-text enabled:hover:bg-primary/20',
  positive: 'bg-success/10 text-gain enabled:hover:bg-success/20',
  neutral: 'bg-highlight/5 text-muted-foreground enabled:hover:bg-highlight/10 enabled:hover:text-foreground',
};

type PageActionProps = Pick<ComponentPropsWithoutRef<'button'>, 'id' | 'onClick' | 'disabled' | 'aria-expanded'> & {
  icon: LucideIcon;
  label: string;
  tone?: keyof typeof tones;
  busy?: boolean;
};

export function PageAction({ icon: Icon, label, tone = 'primary', busy = false, disabled, ...props }: PageActionProps) {
  return (
    <button
      {...props}
      type="button"
      title={label}
      aria-label={label}
      aria-busy={busy}
      disabled={disabled || busy}
      className={`grid size-9 pointer-coarse:size-11 shrink-0 place-items-center rounded-lg cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-50 aria-expanded:bg-primary/25 aria-expanded:ring-1 aria-expanded:ring-primary/50 ${tones[tone]}`}
    >
      <Icon size={20} strokeWidth={2} aria-hidden className={busy ? 'animate-spin' : undefined} />
    </button>
  );
}
