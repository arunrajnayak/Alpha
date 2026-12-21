import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faInbox } from '@fortawesome/free-solid-svg-icons';

export default function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="status" className="glass-card flex flex-col items-center gap-2 px-4 py-8 text-center">
      <FontAwesomeIcon icon={faInbox} aria-hidden="true" className="mb-2 text-3xl text-subdued" />
      <p className="panel-title">{title}</p>
      {detail && <p className="max-w-prose text-sm text-subdued wrap-anywhere">{detail}</p>}
    </div>
  );
}
