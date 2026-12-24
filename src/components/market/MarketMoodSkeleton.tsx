import Skeleton from '@/components/ui/Skeleton';
import styles from './MarketMood.module.css';

export default function MarketMoodSkeleton() {
  return (
    <section id="mood" className="glass-card panel-body scroll-mt-4" aria-busy="true" aria-label="Market Mood Indicator">
      <span role="status" className="sr-only">Loading market mood</span>
      <div aria-hidden="true" className={styles.placeholders}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="panel-title">Market Mood Indicator <span className="text-muted-foreground">(MMI)</span></h2>
          <Skeleton width={166} height={50} />
        </div>
        <div className={`my-5 grid items-center gap-6 lg:gap-12 ${styles.charts}`}>
          <div className={`${styles.gauge} ${styles.emptyGauge} motion-safe:animate-pulse`}>
            <Skeleton width="24%" height="22%" />
            <Skeleton width="34%" height="11%" variant="circular" />
          </div>
          <div className={styles.history}>
            <div className={`relative ${styles.plot}`}>
              <Skeleton height="100%" className="opacity-60" />
              <div className="absolute inset-x-0 top-full mt-1 flex justify-between">
                {[0, 1, 2].map(i => <Skeleton key={i} width={36} height={10} />)}
              </div>
            </div>
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          {[0, 1, 2].map(i => (
            <div key={i}>
              <div className="flex h-4 items-center justify-between">
                <Skeleton width="36%" height={11} />
                <Skeleton width="16%" height={11} />
              </div>
              <Skeleton className="mt-2" height={6} variant="circular" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
