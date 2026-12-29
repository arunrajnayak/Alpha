'use client';

import Link from 'next/link';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { timings } from '@/lib/ui-motion';
import { rankingPanel, rankingRowHeight, rankingRows, rankings, RankingHeader, type RankingKind } from './RankingFrame';
import LiveValue from './LiveValue';

interface RankingCardProps {
    kind: RankingKind;
    items: {
        symbol: string;
        name: string;
        percentChange: number;
        isPortfolio?: boolean;
        dayPnl?: number;
    }[];
    itemVariants: Variants;
    downloading?: boolean;
}

export default function RankingCard({ kind, items, itemVariants, downloading }: RankingCardProps) {
    const style = rankings[kind];
    const performance = kind === 'performance';
    const offset = performance ? { x: -16 } : { y: 16 };

    return (
        <motion.div variants={itemVariants} data-motion-section
            className={rankingPanel}>
            <RankingHeader kind={kind} />
            <div className="relative grid flex-1 auto-rows-fr px-2 py-1.5 tabular-nums"
                style={!performance && items.length ? { gridTemplateRows: `repeat(${rankingRows}, minmax(0, 1fr))` } : undefined}>
                <AnimatePresence mode="popLayout">
                    {items.map(({ symbol, name, percentChange, dayPnl, isPortfolio }, index) => (
                        <motion.div
                            key={symbol}
                            data-motion-item
                            layout={!downloading}
                            initial={downloading ? false : { opacity: 0, ...offset }}
                            animate={{ opacity: 1, x: 0, y: 0 }}
                            exit={{ opacity: 0, ...offset }}
                            transition={downloading ? { duration: 0 } : { duration: timings.reorder }}
                            className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-2 @min-[340px]:gap-x-3 @min-[340px]:px-3
                                ${rankingRowHeight(kind)}
                                ${isPortfolio
                                    ? 'rounded-lg bg-primary/10 ring-1 ring-inset ring-primary/30'
                                    : 'border-b border-border-subtle last:border-transparent hover:bg-glass-fill'}`}
                        >
                            <span className={`grid place-items-center text-xs font-semibold
                                ${performance ? 'size-7 rounded-full' : 'w-4'}
                                ${isPortfolio ? 'bg-primary-50 text-card-alt' : 'text-muted-foreground'}
                                ${performance && !isPortfolio ? 'bg-highlight/10' : ''}`}>
                                {index + 1}
                            </span>
                            <h4 title={name} className={`font-semibold leading-5 @min-[380px]:text-[15px]
                                ${performance ? 'text-balance text-sm' : 'truncate text-[15px]'}
                                ${isPortfolio ? 'text-primary-200' : 'text-foreground'}`}>
                                {!performance && !isPortfolio ? (
                                    <Link
                                        href={`/stock/${encodeURIComponent(symbol)}`}
                                        className="hover:text-primary-text hover:underline transition-colors"
                                    >
                                        {name}
                                    </Link>
                                ) : (
                                    name
                                )}
                            </h4>
                            <div className={`whitespace-nowrap ${percentChange >= 0 ? 'text-gain' : 'text-loss'}
                                ${performance ? 'text-right' : 'flex flex-col items-center gap-0.5'}`}>
                                <div className={`text-[15px] font-bold leading-5 @min-[380px]:text-base
                                    ${performance ? '' : 'min-w-[5.25rem] rounded-md px-2 py-0.5 text-center'}
                                    ${performance ? '' : percentChange >= 0 ? 'bg-success/10' : 'bg-destructive/10'}`}>
                                    <span className="sr-only">Daily change </span>
                                    <LiveValue value={percentChange} format="percent" downloading={downloading} />
                                </div>
                                {dayPnl !== undefined && (
                                    <div className="text-xs font-medium leading-4 opacity-75">
                                        <span className="sr-only">Day P&amp;L </span>
                                        <LiveValue value={dayPnl} format="pnl" downloading={downloading} />
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    ))}
                </AnimatePresence>
                {!items.length && <p className="self-center py-8 text-center text-sm text-muted-foreground">{style.empty}</p>}
            </div>
        </motion.div>
    );
}
