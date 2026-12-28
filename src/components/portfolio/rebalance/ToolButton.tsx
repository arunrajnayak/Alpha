import { IconButton, Tooltip } from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';

export default function ToolButton({ icon, label, onClick, disabled, active, spinning }: {
  icon: IconDefinition; label: string; onClick: () => void;
  disabled?: boolean; active?: boolean; spinning?: boolean;
}) {
  return <Tooltip title={label} arrow>
    <span className="inline-flex">
      <IconButton size="small" aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}>
        <FontAwesomeIcon icon={icon} className={spinning ? 'motion-safe:animate-spin' : ''} />
      </IconButton>
    </span>
  </Tooltip>;
}
