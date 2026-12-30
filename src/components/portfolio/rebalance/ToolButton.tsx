import { IconButton } from '@/components/ui/IconButton';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';

export default function ToolButton({ icon, label, onClick, disabled, active, spinning }: {
  icon: IconDefinition; label: string; onClick: () => void;
  disabled?: boolean; active?: boolean; spinning?: boolean;
}) {
  return (
      <IconButton aria-label={label} aria-pressed={active} isDisabled={disabled} onPress={onClick}>
        <FontAwesomeIcon icon={icon} className={spinning ? 'motion-safe:animate-spin' : ''} />
      </IconButton>
  );
}
