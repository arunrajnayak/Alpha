import Button from '@mui/material/Button';

type Props = {
  label: string;
  retry: () => void;
  stale?: boolean;
  fetching?: boolean;
  failed?: boolean;
};

export function QueryFeedback({ label, retry, stale = false, fetching, failed = true }: Props) {
  if (stale && fetching) {
    return (
      <div role="status" className="fixed right-4 top-4 z-50 flex items-center gap-2 rounded-full bg-card px-3 py-1 text-xs text-primary-light shadow-lg">
        <span className="size-2 animate-pulse rounded-full bg-primary-text" /> Refreshing…
      </div>
    );
  }
  if (!failed) return null;
  return (
    <div role="alert" className={`flex items-center justify-center gap-3 text-sm text-muted-foreground ${stale ? '' : 'glass-card py-8'}`}>
      {stale ? 'Refresh failed. Showing saved data.' : `Couldn’t load ${label}.`}
      <Button size="small" disabled={fetching} onClick={() => retry()}>Retry</Button>
    </div>
  );
}
