'use client';

import { useNearViewport } from './useNearViewport';
import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons';
import { getStockNewsAction } from '@/app/actions/stock-details';
import type { UpstoxNewsArticle } from '@/lib/upstox/news';

interface StockNewsSectionProps {
  instrumentKey: string | null;
}

export default function StockNewsSection({ instrumentKey }: StockNewsSectionProps) {
  const [articles, setArticles] = useState<UpstoxNewsArticle[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const { ref, ready } = useNearViewport();
  useEffect(() => {
    if (!ready) return;
    if (!instrumentKey) return;
    let cancelled = false;
    getStockNewsAction(instrumentKey)
      .then(res => {
        if (!cancelled) {
          setArticles(res);
          setLoadedKey(instrumentKey);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setArticles([]);
          setLoadedKey(instrumentKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ready, instrumentKey]);

  const loading = Boolean(instrumentKey) && loadedKey !== instrumentKey;

  if (!instrumentKey || (!loading && articles.length === 0)) {
    return null;
  }

  return (
    <div ref={ref} className="glass-card panel-body space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="panel-title">News</h2>
        {!loading && articles.length > 0 && (
          <span className="text-[11px] font-medium text-dim tabular-nums">
            Past 7 days
          </span>
        )}
      </div>

      {loading ? (
        <div className="divide-y divide-border-subtle" aria-hidden="true">
          {[0, 1].map(i => (
            <div key={i} className="flex gap-3 py-3 first:pt-1 last:pb-1">
              <div className="w-20 h-14 rounded-lg bg-highlight/10 motion-safe:animate-pulse shrink-0 hidden sm:block" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-[85%] rounded bg-highlight/10 motion-safe:animate-pulse" />
                <div className="h-3 w-full rounded bg-highlight/10 motion-safe:animate-pulse" />
                <div className="h-2.5 w-20 rounded bg-highlight/10 motion-safe:animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-border-subtle">
          {articles.map((item, idx) => {
            const relTime =
              item.publishedTime > 0
                ? formatDistanceToNow(new Date(item.publishedTime), { addSuffix: true })
                : '';
            return (
              <a
                key={`${item.articleLink}-${idx}`}
                href={item.articleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-3 py-3 first:pt-1 last:pb-1 transition-colors"
              >
                {item.thumbnail && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.thumbnail}
                    alt=""
                    loading="lazy"
                    className="w-20 h-14 rounded-lg object-cover bg-raised shrink-0 hidden sm:block"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground group-hover:text-primary-text transition-colors line-clamp-2 leading-snug">
                      {item.heading}
                    </h3>
                    <FontAwesomeIcon
                      icon={faArrowUpRightFromSquare}
                      className="w-2.5 h-2.5 text-dim group-hover:text-primary-text shrink-0 mt-1 transition-colors"
                    />
                  </div>
                  {item.summary && (
                    <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>
                  )}
                  {relTime && (
                    <div className="text-[10px] font-medium text-dim">{relTime}</div>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
