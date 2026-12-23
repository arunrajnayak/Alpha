'use client';

import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendDown, faArrowTrendUp, faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
import LiveValue from './LiveValue';

const styles = {
    gainers: {
        title: 'Top Gainers', icon: faArrowTrendUp, heading: 'text-positive-text',
        empty: 'No gainers today',
    },
    losers: {
        title: 'Top Losers', icon: faArrowTrendDown, heading: 'text-loss',
        empty: 'No losers today',
    },
    performance: {
        title: 'Performance Rank', icon: faScaleBalanced, heading: 'text-primary-text',
        empty: 'Loading indices…',
    },
};

interface RankingCardProps {
    kind: keyof typeof styles;
    items: {
        symbol: string;
        name: string;
        percentChange: number;
        isPortfolio?: boolean;
        holding?: { price: number; pnl: number | null };
    }[];
    itemVariants: Variants;
    downloading?: boolean;
}

export default function RankingCard({ kind, items, itemVariants, downloading }: RankingCardProps) {
    const style = styles[kind];
    const performance = kind === 'performance';
    const offset = performance ? { x: -16 } : { y: 16 };

    return (
        <motion.div variants={itemVariants} data-motion-section
            className="@container overflow-hidden rounded-xl border border-border-subtle bg-card-alt/50">
            <h3 className={`flex items-center gap-2.5 border-b border-border-subtle bg-glass-fill px-5 py-3 text-base font-semibold leading-6 ${performance ? style.heading : 'text-foreground'}`}>
                <FontAwesomeIcon icon={style.icon} className={`w-5 ${style.heading}`} />
                {style.title}
            </h3>
            <div className="relative px-2 py-1.5 tabular-nums">
                <AnimatePresence mode="popLayout">
                    {items.map(({ symbol, name, percentChange, holding, isPortfolio }, index) => (
                        <motion.div
                            key={symbol}
                            data-motion-item
                            layout={!downloading}
                            initial={downloading ? false : { opacity: 0, ...offset }}
                            animate={{ opacity: 1, x: 0, y: 0 }}
                            exit={{ opacity: 0, ...offset }}
                            transition={downloading ? { duration: 0 } : { duration: 0.3 }}
                            className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-2 @min-[340px]:gap-x-3 @min-[340px]:px-3
                                ${holding ? 'min-h-[60px] content-center gap-y-1 py-1.5' : 'min-h-[51px]'}
                                ${isPortfolio
                                    ? 'rounded-lg bg-primary/10 ring-1 ring-inset ring-primary/30'
                                    : 'border-b border-border-subtle last:border-transparent hover:bg-glass-fill'}`}
                        >
                            <span className={`grid place-items-center text-xs font-semibold
                                ${holding ? 'row-span-2 w-4' : 'size-7 rounded-full'}
                                ${isPortfolio ? 'bg-primary-50 text-card-alt' : 'text-muted-foreground'}
                                ${performance && !isPortfolio ? 'bg-highlight/10' : ''}`}>
                                {index + 1}
                            </span>
                            <h4 title={name} className={`font-semibold leading-5 @min-[380px]:text-[15px]
                                ${holding ? 'truncate text-[15px]' : 'text-balance text-sm'}
                                ${isPortfolio ? 'text-primary-200' : 'text-foreground'}`}>
                                {name}
                            </h4>
                            <div className={`whitespace-nowrap text-[15px] font-bold leading-5 @min-[380px]:text-base
                                ${percentChange >= 0 ? 'text-gain' : 'text-loss'}
                                ${holding ? 'min-w-[5.25rem] rounded-md px-2 py-0.5 text-center @min-[420px]:row-span-2 @min-[420px]:py-1' : 'text-right'}
                                ${holding ? (percentChange >= 0 ? 'bg-success/10' : 'bg-destructive/10') : ''}`}>
                                <span className="sr-only">Daily change </span>
                                <LiveValue value={percentChange} format="percent" downloading={downloading} />
                            </div>
                            {holding && (
                                <dl className="col-start-2 col-end-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-muted-foreground @min-[340px]:gap-x-3 @min-[420px]:col-end-3 @min-[420px]:text-[13px]">
                                    <div className="flex items-baseline gap-1 @min-[310px]:min-w-[108px]">
                                        <dt>Price</dt>
                                        <dd className="text-subtle">
                                            <LiveValue value={holding.price} format="price" downloading={downloading} />
                                        </dd>
                                    </div>
                                    <div className="flex items-baseline gap-1 border-l border-highlight/15 pl-2 @min-[340px]:pl-3">
                                        <dt>Day P&amp;L</dt>
                                        <dd className="text-subtle">
                                            {holding.pnl === null ? '****' : <LiveValue value={holding.pnl} format="pnl" downloading={downloading} />}
                                        </dd>
                                    </div>
                                </dl>
                            )}
                        </motion.div>
                    ))}
                </AnimatePresence>
                {!items.length && <p className="py-8 text-center text-sm text-muted-foreground">{style.empty}</p>}
            </div>
        </motion.div>
    );
}
