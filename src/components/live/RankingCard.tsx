'use client';

import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowTrendDown, faArrowTrendUp, faScaleBalanced } from '@fortawesome/free-solid-svg-icons';
import LiveValue from './LiveValue';

const styles = {
    gainers: {
        title: 'Top Gainers', icon: faArrowTrendUp, heading: 'text-positive-text',
        badge: 'bg-success/15 text-gain', empty: 'No gainers today',
    },
    losers: {
        title: 'Top Losers', icon: faArrowTrendDown, heading: 'text-loss',
        badge: 'bg-destructive/15 text-loss', empty: 'No losers today',
    },
    performance: {
        title: 'Performance Rank', icon: faScaleBalanced, heading: 'text-primary-text',
        badge: 'bg-highlight/10 text-muted-foreground', empty: 'Loading indices…',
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
    const offset = kind === 'performance' ? { x: -16 } : { y: 16 };

    return (
        <motion.div variants={itemVariants} data-motion-section
            className="@container overflow-hidden rounded-xl border border-border-subtle bg-card-alt/50">
            <h3 className={`flex items-center gap-2.5 border-b border-border-subtle bg-glass-fill px-5 py-3 text-base font-semibold leading-6 ${style.heading}`}>
                <FontAwesomeIcon icon={style.icon} className="w-5" />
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
                                ${holding ? 'min-h-[60px]' : 'min-h-[51px]'}
                                ${isPortfolio
                                    ? 'rounded-lg bg-primary/10 ring-1 ring-inset ring-primary/30'
                                    : 'border-b border-border-subtle last:border-transparent hover:bg-glass-fill'}`}
                        >
                            <span className={`grid size-7 place-items-center rounded-full text-xs font-semibold ${isPortfolio ? 'bg-primary-50 text-card-alt' : style.badge}`}>
                                {index + 1}
                            </span>
                            <div className="space-y-0.5">
                                <h4 title={name} className={`text-sm font-semibold leading-5 @min-[380px]:text-[15px]
                                    ${holding ? 'truncate' : 'text-balance'} ${isPortfolio ? 'text-primary-200' : 'text-foreground'}`}>
                                    {name}
                                </h4>
                                {holding && (
                                    <div className="text-[13px] leading-4 text-muted-foreground">
                                        <LiveValue value={holding.price} format="price" downloading={downloading} />
                                    </div>
                                )}
                            </div>
                            <div className={`space-y-0.5 whitespace-nowrap text-right ${percentChange >= 0 ? 'text-gain' : 'text-loss'}`}>
                                <div className="text-[15px] font-bold leading-5 @min-[380px]:text-base">
                                    <LiveValue value={percentChange} format="percent" downloading={downloading} />
                                </div>
                                {holding && (
                                    <div className="text-[13px] font-medium leading-4 opacity-80">
                                        {holding.pnl === null ? '****' : <LiveValue value={holding.pnl} format="pnl" downloading={downloading} />}
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    ))}
                </AnimatePresence>
                {!items.length && <p className="py-8 text-center text-sm text-muted-foreground">{style.empty}</p>}
            </div>
        </motion.div>
    );
}
