import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faInbox } from '@fortawesome/free-solid-svg-icons';

export default function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="status" className="alpha-enter glass-card flex flex-col items-center gap-2 px-4 py-8 text-center">
      <FontAwesomeIcon icon={faInbox} aria-hidden="true" className="mb-2 rounded-xl border border-glass-edge bg-primary/10 p-3 text-2xl text-primary-text" />
      <p className="panel-title">{title}</p>
      {detail && <p className="max-w-prose page-subtitle wrap-anywhere">{detail}</p>}
    </div>
  );
}
