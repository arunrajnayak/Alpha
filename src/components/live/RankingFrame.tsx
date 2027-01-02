import { Scale, TrendingDown, TrendingUp } from 'lucide-react';
import Skeleton from '@/components/ui/Skeleton';

export const rankings = {
    gainers: {
        title: 'Top Gainers', icon: TrendingUp, heading: 'text-positive-text',
        empty: 'No gainers today',
    },
    losers: {
        title: 'Top Losers', icon: TrendingDown, heading: 'text-loss',
        empty: 'No losers today',
    },
    performance: {
        title: 'Performance Rank', icon: Scale, heading: 'text-primary-text',
        empty: 'Loading indices…',
    },
};

export type RankingKind = keyof typeof rankings;
export const rankingPanel = '@container flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-card-alt/50';
export const rankingRows = 5;
export const rankingRowHeight = (kind: RankingKind) => kind === 'performance' ? 'min-h-11 md:min-h-[51px]' : 'min-h-[50px] md:min-h-[60px]';

export function RankingHeader({ kind }: { kind: RankingKind }) {
    const style = rankings[kind];
    const performance = kind === 'performance';
    return (
        <h3 className={`flex items-center gap-2.5 border-b border-border-subtle bg-glass-fill px-3 py-2 text-sm md:px-5 md:py-3 md:text-base font-semibold leading-6 ${performance ? style.heading : 'text-foreground'}`}>
            <style.icon className={`size-5 ${style.heading}`} />
            {style.title}
        </h3>
    );
}

export function PendingRankings() {
    return (Object.keys(rankings) as RankingKind[]).map(kind => (
        <div key={kind} className={rankingPanel}>
            <RankingHeader kind={kind} />
            <div className="grid flex-1 auto-rows-fr px-2 py-1.5">
                {Array.from({ length: rankingRows }, (_, index) => (
                    <div key={index} className={`flex items-center justify-between gap-4 px-2 ${rankingRowHeight(kind)}`}>
                        <Skeleton variant="text" width="45%" />
                        <Skeleton variant="text" width="25%" />
                    </div>
                ))}
            </div>
        </div>
    ));
}
