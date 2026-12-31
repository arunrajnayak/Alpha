import { Button, Tooltip } from '@heroui/react';
import type { LucideIcon } from 'lucide-react';

export default function ToolButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  active,
  spinning,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  spinning?: boolean;
}) {
  return (
    <Tooltip delay={200}>
      <Tooltip.Trigger className="inline-flex">
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label={label}
          aria-pressed={active}
          isDisabled={disabled}
          onPress={onClick}
          className={`rb-tool-btn text-muted-foreground hover:text-ring hover:bg-glass-hover ${
            active ? 'text-ring bg-glass-hover' : ''
          }`}
        >
          <Icon className={`size-4 ${spinning ? 'animate-spin' : ''}`} aria-hidden />
        </Button>
      </Tooltip.Trigger>
      <Tooltip.Content className="alpha-popover text-xs px-2 py-1">{label}</Tooltip.Content>
    </Tooltip>
  );
}
