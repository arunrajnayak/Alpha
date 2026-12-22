'use client';

export default function LoadError({ reset }: { reset: () => void }) {
    return <div role="alert" className="glass-card panel-body">
        Unable to load snapshots. Check your connection.
        <button className="ml-3 underline" onClick={reset}>Retry</button>
    </div>;
}
